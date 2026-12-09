import type * as React from 'react'

import type { User } from '../../../auth'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../../../components/ui/dropdown-menu'
import { Icon, type IconName } from '../../../components/ui/icon'
import { useLayoutMode } from '../../../contexts/LayoutModeContext'
import { cn } from '../../../lib/utils'
import type { PreferencesTab } from '../../preferences'
import { getUserIdentity } from '../utils/userIdentity'
import { UserAvatar } from './UserAvatar'

export interface UserMenuProps {
  user?: User
  organization?: string
  onOpenPreferences: (tab: PreferencesTab) => void
  /**
   * Given only when the deployment has a sign-in; without one the menu has
   * no Log out and shows a plain "Guest"
   */
  onLogout?: () => void
}

function MenuItem({
  icon,
  label,
  onSelect,
  danger = false,
}: {
  icon: IconName
  label: string
  onSelect: () => void
  danger?: boolean
}): React.ReactElement {
  return (
    <DropdownMenuItem
      onSelect={onSelect}
      className={cn(
        danger
          ? 'text-destructive-text focus:bg-destructive-hover focus:text-destructive-text'
          : 'focus:bg-app',
      )}
    >
      <Icon
        name={icon}
        size={18}
        className={danger ? undefined : 'text-ink-secondary'}
      />
      {label}
    </DropdownMenuItem>
  )
}

export function UserMenu({
  user,
  organization,
  onOpenPreferences,
  onLogout,
}: UserMenuProps): React.ReactElement {
  const { name, email, initials, picture, subline, isAnonymous } =
    getUserIdentity(user, organization, { hasSignIn: onLogout !== undefined })
  const { compactChrome } = useLayoutMode()
  /** Narrow layouts and public servers show the avatar without labels */
  const isAvatarOnly = compactChrome || isAnonymous === true

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={name}
          className={cn(
            'flex items-center gap-2 rounded-full py-1 pl-1 outline-hidden transition-colors hover:bg-app focus-visible:ring-2 focus-visible:ring-primary/40 data-[state=open]:bg-app',
            isAvatarOnly ? 'justify-center pr-1' : 'pr-2',
            compactChrome && 'min-h-11 min-w-11',
          )}
        >
          <UserAvatar initials={initials} picture={picture} />
          {!isAvatarOnly && (
            <span className="flex flex-col items-start leading-[1.2]">
              <span className="text-12.5 font-medium text-ink">{name}</span>
              {email !== undefined && (
                <span className="text-11 text-ink-muted">{email}</span>
              )}
            </span>
          )}
          {!isAvatarOnly && (
            <Icon name="expand_more" size={18} className="text-ink-muted" />
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className="w-60">
        {isAnonymous !== true ? (
          <div className="mb-1 border-b border-line-soft px-2.5 pb-2.5 pt-2">
            <div className="font-semibold text-ink">{name}</div>
            {subline !== undefined && (
              <div className="text-12 text-ink-muted">{subline}</div>
            )}
          </div>
        ) : (
          /** No one to name without sign-in, but the organization still shows */
          subline !== undefined && (
            <div className="mb-1 border-b border-line-soft px-2.5 pb-2.5 pt-2 font-semibold text-ink">
              {subline}
            </div>
          )
        )}
        <MenuItem
          icon="manage_accounts"
          label="Preferences"
          onSelect={() => onOpenPreferences('general')}
        />
        <MenuItem
          icon="keyboard"
          label="Keyboard shortcuts"
          onSelect={() => onOpenPreferences('keys')}
        />
        <DropdownMenuSeparator />
        <MenuItem
          icon="settings_applications"
          label="Configuration"
          onSelect={() => onOpenPreferences('config')}
        />
        <MenuItem
          icon="info"
          label="About Slim"
          onSelect={() => onOpenPreferences('about')}
        />
        {onLogout !== undefined && (
          <>
            <DropdownMenuSeparator />
            <MenuItem
              icon="logout"
              label="Log out"
              onSelect={onLogout}
              danger
            />
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
