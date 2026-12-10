import { ImagePlus, Trash2 } from 'lucide-react'
import type { ComponentProps } from 'react'
import { tv } from '../../lib/tv'
import { useFileDrop, type FileDropOptions } from '../dropzone/use-file-drop'

const imageSlot = tv({
  slots: {
    root: 'relative flex h-37.5 w-32.5 shrink-0 items-start justify-between overflow-hidden rounded-lg border border-white/8 bg-surface p-2',
    image: 'absolute inset-0 size-full object-cover',
    coverTag: 'relative rounded bg-accent px-2 py-1 font-ui text-[10px] leading-none font-bold tracking-[1px] text-fg uppercase',
    remove: [
      'relative ml-auto inline-flex size-6.5 cursor-pointer items-center justify-center rounded bg-bg/80 text-fg',
      'outline-none hover:bg-bg focus-visible:ring-2 focus-visible:ring-accent/60',
    ],
    removeIcon: 'size-[13px]',
    add: [
      'flex h-37.5 w-32.5 shrink-0 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg',
      'border border-dashed border-accent/35 bg-accent/[0.03] font-ui text-xs text-accent-soft transition-colors',
      'hover:bg-accent/[0.07] focus-within:ring-2 focus-within:ring-accent/60',
      'data-dragging:border-solid data-dragging:border-accent data-dragging:bg-accent/10',
      'data-disabled:cursor-not-allowed data-disabled:opacity-50',
    ],
    addIcon: 'size-5',
  },
  variants: {
    cover: {
      true: { root: 'border-2 border-accent p-[7px]' },
    },
  },
})

const styles = imageSlot()

type ImageSlotRootProps = ComponentProps<'div'> & {
  /** Primeira imagem da galeria: borda de destaque (combine com `ImageSlot.CoverTag`). */
  cover?: boolean
}

/** Miniatura de uma imagem já enviada; recebe `Image`, `CoverTag` e `Remove`. */
function ImageSlotRoot({ cover = false, className, ...props }: ImageSlotRootProps) {
  return <div className={imageSlot({ cover }).root({ className })} {...props} />
}

function ImageSlotImage({ className, alt = '', ...props }: ComponentProps<'img'>) {
  return <img alt={alt} className={styles.image({ className })} {...props} />
}

function ImageSlotCoverTag({ className, children = 'Capa', ...props }: ComponentProps<'span'>) {
  return (
    <span className={styles.coverTag({ className })} {...props}>
      {children}
    </span>
  )
}

function ImageSlotRemove({ className, 'aria-label': label = 'Remover imagem', ...props }: ComponentProps<'button'>) {
  return (
    <button type="button" aria-label={label} className={styles.remove({ className })} {...props}>
      <Trash2 aria-hidden className={styles.removeIcon()} />
    </button>
  )
}

type ImageSlotAddProps = Omit<ComponentProps<'label'>, 'onDragEnter' | 'onDragOver' | 'onDragLeave' | 'onDrop'> &
  FileDropOptions & { name?: string }

/** Slot vazio: clique ou arraste para adicionar imagens. */
function ImageSlotAdd({
  accept = 'image/*',
  multiple,
  disabled,
  onFiles,
  name,
  className,
  children = 'Adicionar',
  ...props
}: ImageSlotAddProps) {
  const { rootProps, inputProps } = useFileDrop({ accept, multiple, disabled, onFiles })
  return (
    <label className={styles.add({ className })} {...rootProps} {...props}>
      <input name={name} {...inputProps} />
      <ImagePlus aria-hidden className={styles.addIcon()} />
      {children}
    </label>
  )
}

export const ImageSlot = {
  Root: ImageSlotRoot,
  Image: ImageSlotImage,
  CoverTag: ImageSlotCoverTag,
  Remove: ImageSlotRemove,
  Add: ImageSlotAdd,
}
