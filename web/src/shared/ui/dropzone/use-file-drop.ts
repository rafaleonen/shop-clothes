import { useState, type ChangeEvent, type DragEvent } from 'react'

/** Confere um arquivo contra o atributo `accept` (".png", "image/*", "image/webp"...). */
export function matchesAccept(file: File, accept?: string) {
  if (!accept) return true
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return accept
    .split(',')
    .map((rule) => rule.trim().toLowerCase())
    .filter(Boolean)
    .some((rule) => {
      if (rule.startsWith('.')) return name.endsWith(rule)
      if (rule.endsWith('/*')) return type.startsWith(rule.slice(0, -1))
      return type === rule
    })
}

export type FileDropOptions = {
  accept?: string
  multiple?: boolean
  disabled?: boolean
  /** Recebe os arquivos escolhidos ou soltos que passam pelo `accept`. Não é chamado com lista vazia. */
  onFiles?: (files: File[]) => void
}

/** Estado de arrasto e handlers para um `<label>` com `<input type="file">` dentro. */
export function useFileDrop({ accept, multiple = false, disabled = false, onFiles }: FileDropOptions) {
  const [dragging, setDragging] = useState(false)

  const emit = (list: FileList | null) => {
    const files = Array.from(list ?? []).filter((file) => matchesAccept(file, accept))
    const selected = multiple ? files : files.slice(0, 1)
    if (selected.length > 0) onFiles?.(selected)
  }

  const rootProps = {
    'data-dragging': dragging || undefined,
    'data-disabled': disabled || undefined,
    onDragEnter: (event: DragEvent<HTMLElement>) => {
      event.preventDefault()
      if (!disabled) setDragging(true)
    },
    onDragOver: (event: DragEvent<HTMLElement>) => {
      event.preventDefault()
    },
    onDragLeave: (event: DragEvent<HTMLElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      event.preventDefault()
      setDragging(false)
      if (!disabled) emit(event.dataTransfer.files)
    },
  }

  const inputProps = {
    type: 'file' as const,
    accept,
    multiple,
    disabled,
    className: 'sr-only',
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      emit(event.target.files)
      // Permite escolher o mesmo arquivo de novo.
      event.target.value = ''
    },
  }

  return { dragging, rootProps, inputProps }
}
