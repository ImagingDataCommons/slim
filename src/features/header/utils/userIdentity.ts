import type { User } from '../../../auth'

export interface UserIdentity {
  /** Primary label: name, else email, else "Guest" */
  name: string
  /** Secondary trigger label, omitted when it would repeat `name` */
  email?: string
  /** Up to two initials, '' when there is nothing to derive them from */
  initials: string
  /** Profile photo URL, drawn over the initials once it loads */
  picture?: string
  /**
   * Menu header line: organization and sign-in state, else the email. On a
   * deployment without sign-in, the organization alone.
   */
  subline?: string
  /**
   * No sign-in on this deployment, so there is no one to name: the header
   * shows the avatar alone, and `name` only labels it for assistive tech
   */
  isAnonymous?: boolean
}

/** Two-letter initials from a display name, e.g. "Elena Kovač" → "EK". */
export function getInitials(name: string | undefined): string {
  if (name === undefined || name.trim() === '') return ''
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase()
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase()
}

function nonEmpty(value: string | undefined): string | undefined {
  return value === undefined || value.trim() === '' ? undefined : value
}

/**
 * What the header shows for the user.
 *
 * - Signed in: their name or email, initials and photo.
 * - Sign-in configured but no user yet: "Guest", "Not signed in".
 * - No sign-in configured (a public server): the avatar alone, as there is
 *   nothing to sign in to; "Guest" only names it for assistive tech. The
 *   menu still names the organization, which belongs to the deployment.
 */
export function getUserIdentity(
  user: User | undefined,
  organization?: string,
  { hasSignIn = true }: { hasSignIn?: boolean } = {},
): UserIdentity {
  if (user === undefined && !hasSignIn) {
    const deployment = nonEmpty(organization)
    return {
      name: 'Guest',
      initials: '',
      isAnonymous: true,
      ...(deployment !== undefined && { subline: deployment }),
    }
  }
  const userName = nonEmpty(user?.name)
  const userEmail = nonEmpty(user?.email)
  const name = userName ?? userEmail ?? 'Guest'
  const email = user === undefined ? 'Not signed in' : userEmail
  const sublineParts = [
    nonEmpty(organization),
    user === undefined ? 'Not signed in' : undefined,
  ].filter((part): part is string => part !== undefined)
  return {
    name,
    email: email !== name ? email : undefined,
    initials: getInitials(userName ?? userEmail),
    ...(user?.picture !== undefined && { picture: user.picture }),
    subline: sublineParts.length > 0 ? sublineParts.join(' · ') : email,
  }
}
