/** skipcq: JS-C1003 */

/** skipcq: JS-C1003 */
import * as dcmjs from 'dcmjs'
/** skipcq: JS-C1003 */
import * as dmv from 'dicom-microscopy-viewer'
import * as dwc from 'dicomweb-client'

import type { DicomWebManagerErrorHandler, ServerSettings } from './AppConfig'
import DicomMetadataStore, {
  type Instance,
} from './services/DICOMMetadataStore'
import NotificationMiddleware, {
  NotificationMiddlewareContext,
} from './services/NotificationMiddleware'
import { isAbortError } from './utils/abort'
import { getOrigin } from './utils/authPolicy'
import { CustomError, errorTypes } from './utils/CustomError'
import { createSingleFlight } from './utils/singleFlight'
import { joinUrl } from './utils/url'
import getXHRRetryHook from './utils/xhrRetryHook'

const { naturalizeDataset } = dcmjs.data.DicomMetaDictionary

/**
 * How the OIDC access token is handled for a store.
 *
 * - `always`: attach it to every request (`sendAuthorization: true`).
 * - `never`: never attach it (`sendAuthorization: false`).
 * - `auto`:  start anonymous and escalate only if the server answers 401/403.
 *
 * `auto` is the default. Staying anonymous until challenged keeps requests
 * CORS-simple and means an open server never sees the token at all.
 */
type AuthorizationMode = 'always' | 'never' | 'auto'

/** Series and instance search against a single store */
export interface StoreSearchClient {
  searchForSeries: (
    options: dwc.api.SearchForSeriesOptions,
  ) => Promise<dwc.api.Series[]>
  searchForInstances: (
    options: dwc.api.SearchForInstancesOptions,
  ) => Promise<dwc.api.Instance[]>
}

interface Store {
  id: string
  read: boolean
  write: boolean
  /** Origin of the service URL; the unit at which consent is recorded. */
  origin: string
  authMode: AuthorizationMode
  /** Whether the token may currently be attached to this store. */
  authGranted: boolean
  /** Set once escalation has been refused, so it is not attempted again. */
  authRefused: boolean
  /** Set once the withheld-credential notice was shown, to report it once. */
  authRefusalReported: boolean
  client: dwc.api.DICOMwebClient
  settings: ServerSettings
  /** False for a default server left blank until the user picks one */
  hasServiceUrl: boolean
  /** Set once a non-DICOM search answer was reported, to report it once */
  nonDicomAnswerReported: boolean
}

/**
 * Decides whether the user's access token may be sent to a given origin.
 * Implemented by the application, which owns the remembered decisions and the
 * consent prompt; the manager only asks.
 */
export interface AuthorizationPolicy {
  /** Whether this origin was already approved, so no request need be refused first. */
  isPreAuthorized: (origin: string) => boolean
  /**
   * Obtain a token for this origin after a 401/403, prompting the user if the
   * origin is not already trusted. Resolves to undefined if the token must not
   * be sent.
   */
  requestAuthorization: (origin: string) => Promise<string | undefined>
}

/**
 * Headers that carry the user's OIDC credentials and are therefore subject to
 * the per-store authorization mode rather than propagated unconditionally.
 */
const AUTH_HEADER_NAMES = new Set(['authorization'])

/** Statuses that indicate a server wants credentials we have not yet sent. */
const AUTH_CHALLENGE_STATUSES = new Set([401, 403])

const getErrorStatus = (error: unknown): number | undefined => {
  const status = (error as { status?: unknown } | null)?.status
  return typeof status === 'number' ? status : undefined
}

/**
 * Whether a server refused a request that we deliberately sent without
 * credentials.
 *
 * This is distinct from a 401 against a credentialed store, which means the
 * token expired. These must not be conflated: the application responds to the
 * latter by renewing the session, up to an interactive redirect to the
 * identity provider. Doing that here would drag the user through a sign-in
 * they may have just declined, and could not help anyway — the request failed
 * because the credential was withheld, not because it was stale.
 */
const isAnonymousChallenge = (store: Store, error: unknown): boolean => {
  const status = getErrorStatus(error)
  return (
    status !== undefined &&
    AUTH_CHALLENGE_STATUSES.has(status) &&
    store.authMode !== 'always' &&
    (wasSentAnonymously(error) ?? !store.authGranted)
  )
}

/** Requests that went out without credentials, tagged as they are sent */
const anonymousRequests = new WeakSet<object>()

/**
 * Request hook recording whether a request carries credentials. A 401 is
 * judged by the request that got it: one sent before a sibling request won
 * the token is still an anonymous challenge, not an expired token.
 */
const tagAnonymousRequest = (
  request: XMLHttpRequest,
  metadata: { headers?: Record<string, string> },
): XMLHttpRequest => {
  const carriesCredentials = Object.keys(metadata.headers ?? {}).some((name) =>
    AUTH_HEADER_NAMES.has(name.toLowerCase()),
  )
  if (!carriesCredentials) anonymousRequests.add(request)
  return request
}

/**
 * Requests of a probe (see `probeStudySearch`). The user did not ask for
 * them, so their failures are only the failed-search report's to judge.
 */
const probeRequests = new WeakSet<object>()
/** True while a probe's search builds its request, which is synchronous */
let isSendingProbe = false

/**
 * Request hook tagging the request a probe sends. dicomweb-client drops
 * every hook of a client unless each declares both parameters, so
 * `_metadata` must stay even though it is not used.
 */
const tagProbeRequest = (
  request: XMLHttpRequest,
  _metadata: unknown,
): XMLHttpRequest => {
  if (isSendingProbe) probeRequests.add(request)
  return request
}

/** Whether a failed request was a probe's */
const isProbeError = (error: unknown): boolean => {
  const request = (error as { request?: unknown } | null)?.request
  return typeof request === 'object' && request !== null
    ? probeRequests.has(request)
    : false
}

/** Whether the failed request carried no credentials, when that is known */
const wasSentAnonymously = (error: unknown): boolean | undefined => {
  const request = (error as { request?: unknown } | null)?.request
  if (typeof request !== 'object' || request === null) return undefined
  return anonymousRequests.has(request)
}

/**
 * Tell the user their token was withheld from a server that wants it, once
 * per store. Reported directly rather than through the DICOMweb error
 * handler, which would treat the 401 as an expired session and start a
 * pointless re-authentication.
 */
const reportWithheldAuthorization = (store: Store): void => {
  if (store.authRefusalReported) {
    return
  }
  store.authRefusalReported = true
  NotificationMiddleware.onError(
    NotificationMiddlewareContext.DICOMWEB,
    new CustomError(
      errorTypes.COMMUNICATION,
      `The DICOMweb server at ${store.origin} requires sign-in, but your ` +
        'access token was not sent to it.',
    ),
  )
}

/** DICOM JSON tag keys used for cross-store deduplication of search results. */
const STUDY_INSTANCE_UID_TAG = '0020000D'
const SERIES_INSTANCE_UID_TAG = '0020000E'
const SOP_INSTANCE_UID_TAG = '00080018'

type DicomJsonObject = Record<string, { Value?: unknown[] } | undefined>

const getDicomTagValue = (
  obj: DicomJsonObject,
  tag: string,
): string | undefined => {
  const value = obj[tag]?.Value?.[0]
  return typeof value === 'string' ? value : undefined
}

/**
 * Build a stable dedup key for a DICOM JSON search result. Falls back to a
 * JSON-stringified representation when no UID is present so we never silently
 * drop entries (e.g. malformed responses) but still merge actual duplicates.
 */
const buildDedupKey = (
  obj: DicomJsonObject,
  tags: readonly string[],
): string => {
  const parts: string[] = []
  for (const tag of tags) {
    const value = getDicomTagValue(obj, tag)
    if (value === undefined) {
      return JSON.stringify(obj)
    }
    parts.push(value)
  }
  return parts.join('|')
}

/**
 * Stores a request may go to. One without a URL yet (a default server left
 * blank for server selection) would send it to Slim's own origin.
 */
const readableStores = (stores: readonly Store[]): Store[] =>
  stores.filter((store) => store.read && store.hasServiceUrl)

/**
 * A search answer as rows. A non-DICOM answer (e.g. an HTML login page or a
 * wrong path) reads as no rows and is reported once per store, by name, so
 * the Debug panel says why that server matched nothing.
 */
const searchRows = <T>(store: Store, items: unknown): T[] => {
  if (Array.isArray(items)) return items as T[]
  if (!store.nonDicomAnswerReported) {
    store.nonDicomAnswerReported = true
    console.warn(
      `The DICOMweb server "${store.id}" (${store.origin}) answered a ` +
        'search with something other than DICOM JSON; treating it as no ' +
        'matches',
    )
  }
  return []
}

/**
 * Failures already reported, per configured server, by kind (an HTTP status,
 * or "unreachable"). Keyed by the configured settings, which every storage
 * class's manager shares, so one wrong server is reported once rather than
 * once per storage class, while a different failure later is still reported.
 */
const reportedSearchFailures = new WeakMap<ServerSettings, Set<string>>()

/** Searches the store as a whole, to tell a wrong URL from a missing study */
type SearchProbe = (store: Store) => Promise<unknown>

/**
 * One study from the store, unscoped: answers on a server that only lacks
 * the study a scoped search asked for, and fails on a wrong URL. Sent as the
 * store's client stands, without asking for authorization, since the user
 * did not ask for it.
 */
const probeStudySearch: SearchProbe = async (store) => {
  /** The client builds and sends the request before it returns */
  isSendingProbe = true
  let search: Promise<unknown>
  try {
    search = store.client.searchForStudies({ queryParams: { limit: 1 } })
  } finally {
    isSendingProbe = false
  }
  return await search
}

/** How long a probe's answer stands before the server is probed again */
const PROBE_ANSWER_MS = 5 * 60 * 1000

/**
 * Per server, whether it answers a plain study search: on one that does, a
 * 404 from a search scoped to one study only means it does not hold that
 * study. Probes in flight are shared, and an answer is reused for a while
 * only, so a server that later breaks is reported.
 */
const serverProbes = new WeakMap<
  ServerSettings,
  { answers: Promise<boolean>; startedAt: number }
>()

/**
 * Whether the server answers at this URL. Any response that is not a 404 or
 * a server error counts: a refused or rejected probe (401, 403, 400 for a
 * query parameter it does not take) still comes from a DICOMweb server.
 */
const serverAnswers = async (
  store: Store,
  probe: SearchProbe,
): Promise<boolean> => {
  const known = serverProbes.get(store.settings)
  if (known !== undefined && Date.now() - known.startedAt < PROBE_ANSWER_MS) {
    return await known.answers
  }
  const answers = probe(store).then(
    () => true,
    (error: unknown) => {
      const status = (error as { status?: unknown } | null)?.status
      return (
        typeof status === 'number' &&
        status > 0 &&
        status !== 404 &&
        status < 500
      )
    },
  )
  serverProbes.set(store.settings, { answers, startedAt: Date.now() })
  return await answers
}

/** A query the server cannot run, rather than a server that is broken */
const REJECTED_QUERY: ReadonlySet<number> = new Set([400])

/**
 * Tell the user that a store failed a search the other stores answered, once
 * per configured server and kind of failure. Searches only fail on a wrong
 * URL or an unreachable server (no matches is a 200), so without this a
 * mistyped `gcp=` store would silently show nothing. Authorization failures
 * are left to the sign-in handling, and HTTP 500 to the server error notice
 * the app's DICOMweb error handler gives.
 *
 * Some servers answer a search scoped to a study they do not hold with 404,
 * so with `probe` a 404 is reported only when the store fails a plain study
 * search too. A wrong path on a server without CORS headers on its errors
 * gives no status at all, as does a network failure; both are reported as
 * not reached.
 */
const reportFailedSearch = async (
  store: Store,
  error: unknown,
  probe?: SearchProbe,
  ignoredStatuses?: ReadonlySet<number>,
): Promise<void> => {
  /** A search the caller cancelled did not fail */
  if (isAbortError(error)) return
  const status = (error as { status?: unknown } | null)?.status
  if (status === 401 || status === 403) return
  if (typeof status === 'number' && ignoredStatuses?.has(status) === true) {
    return
  }
  /** The app's DICOMweb error handler already gives a notice for a 500 */
  if (status === 500) return
  if (
    status === 404 &&
    probe !== undefined &&
    (await serverAnswers(store, probe))
  ) {
    return
  }
  const hasStatus = typeof status === 'number' && status > 0
  const kind = hasStatus ? String(status) : 'unreachable'
  let kinds = reportedSearchFailures.get(store.settings)
  if (kinds === undefined) {
    kinds = new Set()
    reportedSearchFailures.set(store.settings, kinds)
  }
  if (kinds.has(kind)) return
  kinds.add(kind)
  const server =
    `The DICOMweb server "${store.id}" at ` +
    `${store.settings.url ?? store.origin}`
  const message = hasStatus
    ? `${server} could not be searched (HTTP ${String(status)}), so its ` +
      'data is not shown. Check its URL.'
    : `${server} could not be reached or searched, so its data is not ` +
      'shown. Check its URL and the network connection.'
  NotificationMiddleware.onError(
    NotificationMiddlewareContext.DICOMWEB,
    new CustomError(errorTypes.COMMUNICATION, message),
  )
}

/**
 * Run the same DICOMweb operation against every readable store in parallel,
 * merge the results, and de-duplicate them by the supplied DICOM tag keys.
 *
 * Used to support reading derived data (SR/SEG/ANN/PM/PR) from BOTH the
 * primary configured server and any secondary store specified via the URL
 * `gcp` query parameter (see GH-320).
 *
 * Stores are queried independently. Per-store failures are logged but do not
 * abort the merge: a missing/forbidden store on one side should not hide
 * results that are available on the other. When every store fails, the last
 * error is thrown, so an unreachable server is not mistaken for no matches.
 */
const searchAcrossStores = async <T extends DicomJsonObject>(
  stores: Store[],
  dedupTags: readonly string[],
  call: (store: Store) => Promise<T[]>,
  {
    onStoreRows,
    probe,
    ignoredStatuses,
  }: {
    /** Called with each store's rows, in configured store order */
    onStoreRows?: (store: Store, rows: T[]) => void
    /** For searches scoped to a study: checks a store whose search got 404 */
    probe?: SearchProbe
    /** HTTP statuses the caller handles, so a store failing with one is not reported */
    ignoredStatuses?: ReadonlySet<number>
  } = {},
): Promise<T[]> => {
  const readable = readableStores(stores)
  if (readable.length === 0) {
    return []
  }
  /** Errors of the stores that failed, in the order they failed */
  const failures = new Map<Store, unknown>()
  const results = await Promise.all(
    readable.map(async (store) => {
      try {
        return await call(store)
      } catch (error: unknown) {
        failures.set(store, error)
        if (import.meta.env.MODE === 'development') {
          console.warn(
            `search against store "${store.id}" failed; ` +
              'continuing with the remaining stores',
            error,
          )
        }
        return [] as T[]
      }
    }),
  )
  if (failures.size === readable.length) {
    throw [...failures.values()].at(-1)
  }
  for (const [store, error] of failures) {
    reportFailedSearch(store, error, probe, ignoredStatuses).catch(
      (reportError: unknown) => {
        console.error('failed to report a failed search:', reportError)
      },
    )
  }

  const merged: T[] = []
  const seen = new Set<string>()
  for (const [index, answer] of results.entries()) {
    const rows = searchRows<T>(readable[index], answer)
    onStoreRows?.(readable[index], rows)
    for (const item of rows) {
      const key = buildDedupKey(item, dedupTags)
      if (!seen.has(key)) {
        seen.add(key)
        merged.push(item)
      }
    }
  }
  return merged
}

/**
 * Try the same DICOMweb retrieve operation against each readable store in
 * order, returning on the first success and falling through on failures
 * (typically 404 when an instance only exists in a different store).
 *
 * Throws the last encountered error if every store fails so legitimate
 * errors are still surfaced.
 */
const retrieveWithFallback = async <T>(
  stores: Store[],
  call: (store: Store) => Promise<T>,
): Promise<T> => {
  const readable = readableStores(stores)
  if (readable.length === 0) {
    throw new CustomError(
      errorTypes.COMMUNICATION,
      'No readable DICOMweb store is configured.',
    )
  }
  let lastError: unknown
  for (const store of readable) {
    try {
      return await call(store)
    } catch (error: unknown) {
      lastError = error
      if (import.meta.env.MODE === 'development') {
        console.debug(
          `retrieve against store "${store.id}" failed; ` +
            'falling back to the next configured store',
          error,
        )
      }
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error(String(lastError as unknown))
}

/**
 * Maps "studyInstanceUID/seriesInstanceUID" to the configured server that
 * has the series. Shared by every manager: each storage class has its own
 * manager over the same servers, and the one that searched for a series is
 * often not the one that retrieves it (SEG metadata is searched through the
 * Segmentation manager, LABELMAP frames are retrieved through the Labelmap
 * Segmentation one). Keyed by the server settings those managers share.
 */
const seriesServers = new Map<string, ServerSettings>()

/** Series remembered at most; the least recently found is forgotten first */
const SERIES_SERVERS_LIMIT = 10_000

/** Remember the server of a series, most recent last */
const rememberSeriesServer = (
  cacheKey: string,
  settings: ServerSettings,
): void => {
  seriesServers.delete(cacheKey)
  seriesServers.set(cacheKey, settings)
  while (seriesServers.size > SERIES_SERVERS_LIMIT) {
    const oldest = seriesServers.keys().next().value
    if (oldest === undefined) break
    seriesServers.delete(oldest)
  }
}

/** This manager's store for the server remembered for a series */
const rememberedStore = (
  readable: readonly Store[],
  cacheKey: string | undefined,
): Store | undefined => {
  if (cacheKey == null) return undefined
  const settings = seriesServers.get(cacheKey)
  return settings === undefined
    ? undefined
    : readable.find((store) => store.settings === settings)
}

/**
 * Build the cache key for a series.
 */
const buildSeriesCacheKey = (
  studyInstanceUID: string,
  seriesInstanceUID: string,
): string => `${studyInstanceUID}/${seriesInstanceUID}`

/**
 * Try stores in an optimized order: if a cached store exists for the given
 * series, try it first to avoid 404s on other stores. Falls back to the
 * standard order if the cached store fails or no cache exists.
 *
 * On success, caches the store for subsequent requests to the same series.
 */
const retrieveWithCachedFallback = async <T>(
  stores: Store[],
  call: (store: Store) => Promise<T>,
  cacheKey?: string,
): Promise<T> => {
  const readable = readableStores(stores)
  if (readable.length === 0) {
    throw new CustomError(
      errorTypes.COMMUNICATION,
      'No readable DICOMweb store is configured.',
    )
  }

  /** Reorder stores to try the cached one first if available. */
  let orderedStores = readable
  const cachedStore = rememberedStore(readable, cacheKey)
  if (cachedStore !== undefined) {
    orderedStores = [cachedStore, ...readable.filter((s) => s !== cachedStore)]
  }

  let lastError: unknown
  for (const store of orderedStores) {
    try {
      const result = await call(store)
      /** Cache the successful store for future requests to this series. */
      if (cacheKey != null) {
        rememberSeriesServer(cacheKey, store.settings)
      }
      return result
    } catch (error: unknown) {
      lastError = error
      if (import.meta.env.MODE === 'development') {
        console.debug(
          `retrieve against store "${store.id}" failed; ` +
            'falling back to the next configured store',
          error,
        )
      }
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error(String(lastError as unknown))
}

export default class DicomWebManager implements dwc.api.DICOMwebClient {
  private readonly stores: Store[] = []

  private readonly handleError: DicomWebManagerErrorHandler

  private authorizationPolicy?: AuthorizationPolicy

  /** Most recent token, retained so a later grant can be applied immediately. */
  private currentAuthorization?: string

  /**
   * Collapses escalations by origin. Parallel requests to the same server
   * routinely fail together; without this the policy would be asked once per
   * failed request instead of once per server. The policy collapses across
   * managers too, since each storage class has its own.
   */
  private readonly authorizationGate = createSingleFlight<string | undefined>()

  constructor({
    baseUri,
    settings,
    onError,
  }: {
    baseUri: string
    settings: ServerSettings[]
    onError?: DicomWebManagerErrorHandler
  }) {
    if (onError != null) {
      this.handleError = onError
    } else {
      this.handleError = (error, serverSettings) => {
        if (import.meta.env.MODE === 'development') {
          console.error(error, serverSettings)
        }
      }
    }

    if (settings.length === 0) {
      NotificationMiddleware.onError(
        NotificationMiddlewareContext.SLIM,
        new CustomError(
          errorTypes.COMMUNICATION,
          'At least one server needs to be configured.',
        ),
      )
    }

    settings.forEach((serverSettings) => {
      if (serverSettings === undefined) {
        NotificationMiddleware.onError(
          NotificationMiddlewareContext.SLIM,
          new CustomError(
            errorTypes.COMMUNICATION,
            'At least one server needs to be configured.',
          ),
        )
      }

      /** Index this store will occupy; lets the interceptor find its state. */
      const storeIndex = this.stores.length

      let serviceUrl: string
      if (serverSettings.url !== undefined) {
        serviceUrl = serverSettings.url
      } else if (serverSettings.path !== undefined) {
        serviceUrl = joinUrl(serverSettings.path, baseUri)
      } else {
        throw new CustomError(
          errorTypes.COMMUNICATION,
          `The DICOMweb server "${serverSettings.id}" needs a "url" or a "path".`,
        )
      }

      const hasHttpsUrl = (url?: string): boolean =>
        url?.startsWith('https') ?? false

      const clientSettings: dwc.api.DICOMwebClientOptions = {
        url: serviceUrl,
      }

      const shouldUpgradeInsecure =
        serverSettings.upgradeInsecureRequests === true &&
        [
          serviceUrl,
          serverSettings.qidoPathPrefix,
          serverSettings.wadoPathPrefix,
          serverSettings.stowPathPrefix,
        ].some(hasHttpsUrl)

      if (serverSettings.qidoPathPrefix !== undefined) {
        clientSettings.qidoURLPrefix = serverSettings.qidoPathPrefix
      }
      if (serverSettings.wadoPathPrefix !== undefined) {
        clientSettings.wadoURLPrefix = serverSettings.wadoPathPrefix
      }
      if (serverSettings.stowPathPrefix !== undefined) {
        clientSettings.stowURLPrefix = serverSettings.stowPathPrefix
      }

      if (shouldUpgradeInsecure) {
        clientSettings.headers = {
          ...clientSettings.headers,
          'Content-Security-Policy': 'upgrade-insecure-requests',
        }
      }

      clientSettings.requestHooks = [
        ...(serverSettings.retry !== undefined
          ? [getXHRRetryHook(serverSettings.retry)]
          : []),
        tagAnonymousRequest,
        tagProbeRequest,
      ]

      clientSettings.errorInterceptor = (
        error: dwc.api.DICOMwebClientError,
      ) => {
        /** A probe's failure is judged by the failed-search report alone */
        if (isProbeError(error)) return
        const store = this.stores[storeIndex]
        if (store !== undefined && isAnonymousChallenge(store, error)) {
          /**
           * The store was queried anonymously and the server asked for
           * credentials. `callStore` owns this case: it escalates if it can and
           * reports the withheld credential if it cannot. Passing it to the
           * general handler would additionally trigger the expired-token
           * recovery, which does not apply here.
           */
          return
        }
        this.handleError(error, serverSettings)
      }

      let authMode: AuthorizationMode = 'auto'
      if (serverSettings.sendAuthorization === true) {
        authMode = 'always'
      } else if (serverSettings.sendAuthorization === false) {
        authMode = 'never'
      }

      this.stores.push({
        id: serverSettings.id,
        write: serverSettings.write ?? false,
        read: serverSettings.read ?? true,
        origin: getOrigin(serviceUrl) ?? serviceUrl,
        authMode,
        authGranted: authMode === 'always',
        authRefused: false,
        authRefusalReported: false,
        client: new dwc.api.DICOMwebClient(clientSettings),
        settings: serverSettings,
        hasServiceUrl: serviceUrl.trim() !== '',
        nonDicomAnswerReported: false,
      })
    })
  }

  get baseURL(): string {
    return this.stores[0].client.baseURL
  }

  /**
   * Install the policy that decides which origins may receive the access token.
   * Stores whose origin was already approved in an earlier session pick the
   * token up immediately, so those servers never see an anonymous request.
   */
  setAuthorizationPolicy = (policy: AuthorizationPolicy): void => {
    this.authorizationPolicy = policy
    if (this.currentAuthorization !== undefined) {
      this.updateHeaders({ Authorization: this.currentAuthorization })
    }
  }

  /**
   * Whether the token may be attached to this store right now.
   *
   * For `auto` stores this consults the policy, so an origin the user approved
   * in an earlier session is credentialed from the first request rather than
   * after another refusal.
   */
  private readonly mayAttachAuthorization = (store: Store): boolean => {
    if (store.authMode === 'always') {
      return true
    }
    if (store.authMode === 'never' || store.authRefused) {
      return false
    }
    if (store.authGranted) {
      return true
    }
    if (this.authorizationPolicy?.isPreAuthorized(store.origin) === true) {
      store.authGranted = true
      return true
    }
    return false
  }

  /**
   * Whether an anonymous challenge can still be escalated from, i.e. the store
   * is negotiating, has not already been refused, and a policy exists to ask.
   */
  private readonly isAuthChallenge = (store: Store, error: unknown): boolean =>
    isAnonymousChallenge(store, error) &&
    store.authMode === 'auto' &&
    !store.authRefused &&
    this.authorizationPolicy !== undefined

  /**
   * Ask the policy for a token for this store's origin, collapsing concurrent
   * requests so the user is prompted once per server rather than once per
   * failed DICOMweb call.
   */
  private readonly resolveAuthorization = async (
    store: Store,
  ): Promise<string | undefined> => {
    const policy = this.authorizationPolicy
    if (policy === undefined) {
      return undefined
    }
    return await this.authorizationGate(
      store.origin,
      async () => await policy.requestAuthorization(store.origin),
    )
  }

  /**
   * Run a DICOMweb call against one store, escalating from anonymous to
   * authenticated if the server demands credentials and the user allows it.
   *
   * The call is retried at most once, and only after a 401/403 — so nothing was
   * stored or returned on the first attempt and re-sending is safe even for
   * STOW-RS.
   */
  private readonly callStore = async <T>(
    store: Store,
    call: (client: dwc.api.DICOMwebClient) => Promise<T>,
  ): Promise<T> => {
    try {
      return await call(store.client)
    } catch (error: unknown) {
      if (store.authGranted && isAnonymousChallenge(store, error)) {
        /**
         * Sent before a sibling request won the token for this store; send
         * it again with the token instead of asking or renewing
         */
        return await call(store.client)
      }
      if (!this.isAuthChallenge(store, error)) {
        if (isAnonymousChallenge(store, error)) {
          /**
           * Already refused, or configured `sendAuthorization: false` against a
           * server that wants credentials. The interceptor stayed quiet, so say
           * so here.
           */
          reportWithheldAuthorization(store)
        }
        throw error
      }
      const authorization = await this.resolveAuthorization(store)
      if (authorization === undefined) {
        /** Consent refused, or no token exists to send. */
        store.authRefused = true
        reportWithheldAuthorization(store)
        throw error
      }
      store.authGranted = true
      /**
       * Apply through the normal path rather than writing this one client's
       * header. The grant is recorded per origin, so every other store the
       * policy now permits — a sibling on the same origin, or one approved
       * earlier — picks the token up here instead of each having to be refused
       * once first. Per-store filtering still applies, so an open or refused
       * store is untouched.
       */
      this.updateHeaders({ Authorization: authorization })
      return await call(store.client)
    }
  }

  /**
   * Update auth (or other) headers on every wrapped store so token refreshes
   * propagate to the primary AND secondary endpoints.
   *
   * Credential headers are filtered per store: a server configured as open, or
   * one that has not yet been approved for this origin, keeps receiving
   * anonymous requests. Non-credential headers propagate to every store.
   */
  updateHeaders = (fields: { [name: string]: string }): void => {
    for (const [name, value] of Object.entries(fields)) {
      const isAuthHeader = AUTH_HEADER_NAMES.has(name.toLowerCase())
      if (isAuthHeader) {
        this.currentAuthorization = value
      }
      for (const store of this.stores) {
        if (isAuthHeader && !this.mayAttachAuthorization(store)) {
          continue
        }
        store.client.headers[name] = value
      }
    }
  }

  get headers(): { [name: string]: string } {
    return this.stores[0].client.headers
  }

  /**
   * Store new instances in the first writable configured store. Picking the
   * first writable (rather than always store[0]) keeps backwards compatibility
   * with single-store deployments while letting STOW route to the secondary
   * (`gcp=` URL) annotation store when present.
   */
  storeInstances = async (
    options: dwc.api.StoreInstancesOptions,
  ): Promise<void> => {
    const writable = this.stores.find((s) => s.write && s.hasServiceUrl)
    if (writable === undefined) {
      return await Promise.reject(new Error('Store is not writable.'))
    }
    return await this.callStore(
      writable,
      async (client) => await client.storeInstances(options),
    )
  }

  /**
   * Search every readable store for studies. With `ignoreRejectedQuery`, a
   * store answering HTTP 400 (it cannot search one of the attributes, as
   * Google Healthcare does for `StudyID`) is not reported as a broken server.
   */
  searchForStudies = async (
    options: dwc.api.SearchForStudiesOptions,
    { ignoreRejectedQuery = false }: { ignoreRejectedQuery?: boolean } = {},
  ): Promise<dwc.api.Study[]> => {
    const merged = await searchAcrossStores(
      this.stores,
      [STUDY_INSTANCE_UID_TAG],
      async (store) =>
        await this.callStore(
          store,
          async (client) =>
            (await client.searchForStudies(
              options,
            )) as unknown as DicomJsonObject[],
        ),
      { ignoredStatuses: ignoreRejectedQuery ? REJECTED_QUERY : undefined },
    )
    return merged as unknown as dwc.api.Study[]
  }

  private readonly storeSearchClientCache = new WeakMap<
    Store,
    StoreSearchClient
  >()

  /**
   * One search client per readable store, for callers that page each store
   * on its own (a shared QIDO offset is only right for one store). Clients
   * are stable, so per-server state can be keyed on them.
   */
  storeSearchClients = (): StoreSearchClient[] =>
    readableStores(this.stores).map((store) => {
      let client = this.storeSearchClientCache.get(store)
      if (client === undefined) {
        client = {
          searchForSeries: async (options) =>
            searchRows<dwc.api.Series>(
              store,
              await this.callStore(
                store,
                async (storeClient) =>
                  await storeClient.searchForSeries(options),
              ),
            ),
          searchForInstances: async (options) =>
            searchRows<dwc.api.Instance>(
              store,
              await this.callStore(
                store,
                async (storeClient) =>
                  await storeClient.searchForInstances(options),
              ),
            ),
        }
        this.storeSearchClientCache.set(store, client)
      }
      return client
    })

  searchForSeries = async (
    options: dwc.api.SearchForSeriesOptions,
  ): Promise<dwc.api.Series[]> => {
    const readable = readableStores(this.stores)
    const merged = await searchAcrossStores(
      this.stores,
      [STUDY_INSTANCE_UID_TAG, SERIES_INSTANCE_UID_TAG],
      async (store) =>
        await this.callStore(
          store,
          async (client) =>
            (await client.searchForSeries(
              options,
            )) as unknown as DicomJsonObject[],
        ),
      {
        /**
         * Remember the first configured store that has each series, so a
         * later retrieve goes there first instead of failing on the other
         * stores. A store already remembered (also by a retrieve that
         * worked) is kept.
         */
        onStoreRows: (store, rows) => {
          for (const row of rows) {
            const studyInstanceUID = getDicomTagValue(
              row,
              STUDY_INSTANCE_UID_TAG,
            )
            const seriesInstanceUID = getDicomTagValue(
              row,
              SERIES_INSTANCE_UID_TAG,
            )
            if (
              studyInstanceUID === undefined ||
              seriesInstanceUID === undefined
            )
              continue
            const cacheKey = buildSeriesCacheKey(
              studyInstanceUID,
              seriesInstanceUID,
            )
            /**
             * Keep a server this manager has (the first configured, or one a
             * retrieve confirmed); replace one it does not, e.g. from before a
             * server switch.
             */
            if (rememberedStore(readable, cacheKey) === undefined) {
              rememberSeriesServer(cacheKey, store.settings)
            }
          }
        },
        probe: options.studyInstanceUID != null ? probeStudySearch : undefined,
      },
    )
    return merged as unknown as dwc.api.Series[]
  }

  searchForInstances = async (
    options: dwc.api.SearchForInstancesOptions,
  ): Promise<dwc.api.Instance[]> => {
    const merged = await searchAcrossStores(
      this.stores,
      [STUDY_INSTANCE_UID_TAG, SERIES_INSTANCE_UID_TAG, SOP_INSTANCE_UID_TAG],
      async (store) =>
        await this.callStore(
          store,
          async (client) =>
            (await client.searchForInstances(
              options,
            )) as unknown as DicomJsonObject[],
        ),
      {
        probe: options.studyInstanceUID != null ? probeStudySearch : undefined,
      },
    )
    return merged as unknown as dwc.api.Instance[]
  }

  retrieveStudyMetadata = async (
    options: dwc.api.RetrieveStudyMetadataOptions,
  ): Promise<dwc.api.Metadata[]> => {
    const studySummaryMetadata = await retrieveWithFallback(
      this.stores,
      async (store) =>
        await this.callStore(
          store,
          async (client) => await client.retrieveStudyMetadata(options),
        ),
    )
    const naturalized = naturalizeDataset(studySummaryMetadata)
    DicomMetadataStore.addStudy(naturalized)
    return studySummaryMetadata
  }

  retrieveSeriesMetadata = async (
    options: dwc.api.RetrieveSeriesMetadataOptions,
  ): Promise<dwc.api.Metadata[]> => {
    const cacheKey = buildSeriesCacheKey(
      options.studyInstanceUID,
      options.seriesInstanceUID,
    )
    const seriesSummaryMetadata = await retrieveWithCachedFallback(
      this.stores,
      async (store) =>
        await this.callStore(
          store,
          async (client) => await client.retrieveSeriesMetadata(options),
        ),
      cacheKey,
    )
    const naturalized = seriesSummaryMetadata.map(naturalizeDataset)
    DicomMetadataStore.addSeriesMetadata(naturalized, true)
    return seriesSummaryMetadata
  }

  retrieveInstanceMetadata = async (
    options: dwc.api.RetrieveInstanceMetadataOptions,
  ): Promise<dwc.api.Metadata[]> => {
    const cacheKey = buildSeriesCacheKey(
      options.studyInstanceUID,
      options.seriesInstanceUID,
    )
    return await retrieveWithCachedFallback(
      this.stores,
      async (store) =>
        await this.callStore(
          store,
          async (client) => await client.retrieveInstanceMetadata(options),
        ),
      cacheKey,
    )
  }

  retrieveInstance = async (
    options: dwc.api.RetrieveInstanceOptions,
  ): Promise<dwc.api.Dataset> => {
    const cacheKey = buildSeriesCacheKey(
      options.studyInstanceUID,
      options.seriesInstanceUID,
    )
    const instance = await retrieveWithCachedFallback(
      this.stores,
      async (store) =>
        await this.callStore(
          store,
          async (client) => await client.retrieveInstance(options),
        ),
      cacheKey,
    )
    const data = dcmjs.data.DicomMessage.readFile(instance)
    const { dataset } = dmv.metadata.formatMetadata(data.dict)
    DicomMetadataStore.addInstances([dataset as Instance])
    return instance
  }

  retrieveInstanceFrames = async (
    options: dwc.api.RetrieveInstanceFramesOptions,
  ): Promise<dwc.api.Pixeldata[]> => {
    const cacheKey = buildSeriesCacheKey(
      options.studyInstanceUID,
      options.seriesInstanceUID,
    )
    return await retrieveWithCachedFallback(
      this.stores,
      async (store) =>
        await this.callStore(
          store,
          async (client) => await client.retrieveInstanceFrames(options),
        ),
      cacheKey,
    )
  }

  retrieveInstanceRendered = async (
    options: dwc.api.RetrieveInstanceRenderedOptions,
  ): Promise<dwc.api.Pixeldata> => {
    const cacheKey = buildSeriesCacheKey(
      options.studyInstanceUID,
      options.seriesInstanceUID,
    )
    return await retrieveWithCachedFallback(
      this.stores,
      async (store) =>
        await this.callStore(
          store,
          async (client) => await client.retrieveInstanceRendered(options),
        ),
      cacheKey,
    )
  }

  retrieveInstanceFramesRendered = async (
    options: dwc.api.RetrieveInstanceFramesRenderedOptions,
  ): Promise<dwc.api.Pixeldata> => {
    const cacheKey = buildSeriesCacheKey(
      options.studyInstanceUID,
      options.seriesInstanceUID,
    )
    return await retrieveWithCachedFallback(
      this.stores,
      async (store) =>
        await this.callStore(
          store,
          async (client) =>
            await client.retrieveInstanceFramesRendered(options),
        ),
      cacheKey,
    )
  }

  retrieveBulkData = async (
    options: dwc.api.RetrieveBulkDataOptions,
  ): Promise<dwc.api.Bulkdata[]> => {
    return await retrieveWithFallback(
      this.stores,
      async (store) =>
        await this.callStore(
          store,
          async (client) => await client.retrieveBulkData(options),
        ),
    )
  }
}
