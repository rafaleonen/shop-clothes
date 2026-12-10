import { ImagePlus } from 'lucide-react'
import type { ComponentProps } from 'react'
import { tv } from '../../lib/tv'
import { useFileDrop, type FileDropOptions } from './use-file-drop'

const dropzone = tv({
  slots: {
    root: [
      'flex h-50 w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-accent/40 bg-accent/[0.04] p-6 text-center transition-colors',
      'hover:bg-accent/[0.07] focus-within:ring-2 focus-within:ring-accent/60',
      'data-dragging:border-solid data-dragging:border-accent data-dragging:bg-accent/10',
      'data-disabled:cursor-not-allowed data-disabled:opacity-50',
    ],
    icon: 'inline-flex size-11 items-center justify-center rounded-full bg-accent/[0.18] text-accent-soft [&>svg]:size-5',
    title: 'font-sans text-sm font-semibold text-fg',
    description: 'font-ui text-[13px] text-accent-soft',
  },
})

const styles = dropzone()

type DropzoneRootProps = Omit<ComponentProps<'label'>, 'onDragEnter' | 'onDragOver' | 'onDragLeave' | 'onDrop'> &
  FileDropOptions & {
    /** `name` do input de arquivo, para formulários. */
    name?: string
  }

/** Área de upload: clique para escolher ou arraste arquivos; entrega os válidos em `onFiles`. */
function DropzoneRoot({ accept, multiple, disabled, onFiles, name, className, children, ...props }: DropzoneRootProps) {
  const { rootProps, inputProps } = useFileDrop({ accept, multiple, disabled, onFiles })
  return (
    <label className={styles.root({ className })} {...rootProps} {...props}>
      <input name={name} {...inputProps} />
      {children}
    </label>
  )
}

/** Círculo do ícone; usa `image-plus` quando não recebe filhos. */
function DropzoneIcon({ className, children, ...props }: ComponentProps<'span'>) {
  return (
    <span aria-hidden className={styles.icon({ className })} {...props}>
      {children ?? <ImagePlus />}
    </span>
  )
}

function DropzoneTitle({ className, ...props }: ComponentProps<'span'>) {
  return <span className={styles.title({ className })} {...props} />
}

function DropzoneDescription({ className, ...props }: ComponentProps<'span'>) {
  return <span className={styles.description({ className })} {...props} />
}

export const Dropzone = {
  Root: DropzoneRoot,
  Icon: DropzoneIcon,
  Title: DropzoneTitle,
  Description: DropzoneDescription,
}
