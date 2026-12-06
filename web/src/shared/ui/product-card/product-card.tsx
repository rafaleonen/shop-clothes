import type { ComponentProps } from 'react'
import { tv } from '../../lib/tv'

const productCard = tv({
  slots: {
    root: 'group/product flex w-75 flex-col gap-4',
    media: 'relative h-75 w-full overflow-hidden rounded-lg bg-surface',
    image: 'size-full object-cover transition-transform duration-300 group-hover/product:scale-[1.03]',
    tag: 'absolute top-3.5 left-3.5 rounded bg-bg/80 px-2.5 py-1.5 font-ui text-[11px] font-semibold tracking-[1.5px] text-fg uppercase',
    info: 'flex w-full items-start justify-between gap-3',
    details: 'flex min-w-0 flex-col gap-1',
    name: 'truncate font-display text-title text-fg',
    meta: 'font-ui text-caption text-muted',
    price: 'shrink-0 font-display text-price text-fg',
  },
})

const styles = productCard()

function ProductCardRoot({ className, ...props }: ComponentProps<'article'>) {
  return <article className={styles.root({ className })} {...props} />
}

/** Container da imagem; aceita `ProductCard.Image` e `ProductCard.Tag` como filhos. */
function ProductCardMedia({ className, ...props }: ComponentProps<'div'>) {
  return <div className={styles.media({ className })} {...props} />
}

function ProductCardImage({ className, alt = '', ...props }: ComponentProps<'img'>) {
  return <img alt={alt} loading="lazy" className={styles.image({ className })} {...props} />
}

function ProductCardTag({ className, ...props }: ComponentProps<'span'>) {
  return <span className={styles.tag({ className })} {...props} />
}

function ProductCardInfo({ className, ...props }: ComponentProps<'div'>) {
  return <div className={styles.info({ className })} {...props} />
}

function ProductCardDetails({ className, ...props }: ComponentProps<'div'>) {
  return <div className={styles.details({ className })} {...props} />
}

function ProductCardName({ className, ...props }: ComponentProps<'h3'>) {
  return <h3 className={styles.name({ className })} {...props} />
}

function ProductCardMeta({ className, ...props }: ComponentProps<'p'>) {
  return <p className={styles.meta({ className })} {...props} />
}

function ProductCardPrice({ className, ...props }: ComponentProps<'span'>) {
  return <span className={styles.price({ className })} {...props} />
}

export const ProductCard = {
  Root: ProductCardRoot,
  Media: ProductCardMedia,
  Image: ProductCardImage,
  Tag: ProductCardTag,
  Info: ProductCardInfo,
  Details: ProductCardDetails,
  Name: ProductCardName,
  Meta: ProductCardMeta,
  Price: ProductCardPrice,
}
