import type { ComponentProps } from 'react'
import { tv } from '../../lib/tv'

const avatar = tv({
  slots: {
    group: 'inline-flex items-center gap-3',
    root: 'inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent/18',
    image: 'size-full object-cover',
    initials: 'font-display text-xs font-bold text-enviado uppercase',
    name: 'font-sans text-sm font-semibold text-fg',
  },
})

const styles = avatar()

/** Avatar + nome lado a lado ("Avatar Name"). */
function AvatarGroup({ className, ...props }: ComponentProps<'div'>) {
  return <div className={styles.group({ className })} {...props} />
}

function AvatarRoot({ className, ...props }: ComponentProps<'span'>) {
  return <span className={styles.root({ className })} {...props} />
}

function AvatarImage({ className, alt = '', ...props }: ComponentProps<'img'>) {
  return <img alt={alt} className={styles.image({ className })} {...props} />
}

function AvatarInitials({ className, ...props }: ComponentProps<'span'>) {
  return <span className={styles.initials({ className })} {...props} />
}

function AvatarName({ className, ...props }: ComponentProps<'span'>) {
  return <span className={styles.name({ className })} {...props} />
}

export const Avatar = {
  Group: AvatarGroup,
  Root: AvatarRoot,
  Image: AvatarImage,
  Initials: AvatarInitials,
  Name: AvatarName,
}
