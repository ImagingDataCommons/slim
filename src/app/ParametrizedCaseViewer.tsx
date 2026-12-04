import { type JSX, useMemo } from 'react'
import { Navigate, useParams } from 'react-router'

import type AppConfig from '../AppConfig'
import type { User } from '../auth'
import CaseViewer from '../components/CaseViewer'
import { ValidationProvider } from '../contexts/ValidationContext'
import { resolveToolbarTools } from '../features/viewer/utils/toolbarTools'
import type { AppInfo } from '../utils/appInfo'
import type { ClientMapping } from './clientMapping'

export interface ParametrizedCaseViewerProps {
  clients: ClientMapping
  user?: User
  app: AppInfo
  config: AppConfig
}

export function ParametrizedCaseViewer({
  clients,
  user,
  app,
  config,
}: ParametrizedCaseViewerProps): JSX.Element {
  const { studyInstanceUID } = useParams()
  /** Once per config, so a misconfigured list warns once, not every render */
  const toolbarTools = useMemo(() => resolveToolbarTools(config), [config])

  if (studyInstanceUID === undefined) {
    return <Navigate to="/" replace />
  }

  /**
   * On by default: DMV used to turn preloading on for any given value, so
   * Slim always preloaded one level
   */
  const preload = config.preload ?? true
  return (
    <ValidationProvider clients={clients} studyInstanceUID={studyInstanceUID}>
      <CaseViewer
        clients={clients}
        user={user}
        annotations={config.annotations}
        preload={preload}
        app={app}
        toolbarTools={toolbarTools}
        enableMemoryMonitoring={config.enableMemoryMonitoring ?? true}
        studyInstanceUID={studyInstanceUID}
      />
    </ValidationProvider>
  )
}
