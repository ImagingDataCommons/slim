import type * as React from 'react'
import { useState } from 'react'

import { Icon } from '../../../components/ui/icon'

export interface UserAvatarProps {
  /** Up to two letters; '' shows a person icon */
  initials: string
  /** Profile photo URL from the identity provider */
  picture?: string
}

/**
 * The signed-in user's round avatar: their profile photo when the provider
 * gives one, over their initials. The initials show while the photo loads
 * and stay if it fails, so the avatar is never blank.
 */
export function UserAvatar({
  initials,
  picture,
}: UserAvatarProps): React.ReactElement {
  /** The photo URL that failed to load; a new URL gets a fresh try */
  const [failedPicture, setFailedPicture] = useState<string>()
  const showsPicture = picture !== undefined && picture !== failedPicture

  return (
    <span className="relative grid h-7 w-7 flex-none place-items-center overflow-hidden rounded-full bg-primary-soft text-11 font-semibold text-primary">
      {initials !== '' ? initials : <Icon name="person" size={16} />}
      {showsPicture && (
        <img
          src={picture}
          alt=""
          /**
           * Google's photo host can refuse requests that carry a referrer,
           * and the viewer's URL is no business of the provider anyway
           */
          referrerPolicy="no-referrer"
          draggable={false}
          onError={() => setFailedPicture(picture)}
          className="absolute inset-0 size-full object-cover"
        />
      )}
    </span>
  )
}
