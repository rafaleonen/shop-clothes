#!/bin/bash
# Hook "ready" do LocalStack: roda toda vez que o container fica pronto.
# Cria o bucket e envia as imagens listadas em /seed/images.tsv como products/<image_id>.webp.
# Idempotente: o bucket só é criado se não existir e o upload sobrescreve a mesma chave.
set -euo pipefail

BUCKET="${S3_BUCKET:-shop-products}"
SEED_DIR=/seed

awslocal s3api head-bucket --bucket "$BUCKET" >/dev/null 2>&1 \
  || awslocal s3 mb "s3://$BUCKET"

# Leitura pública: o web pode montar a URL direto (http://localhost:4566/<bucket>/products/<id>.webp).
awslocal s3api put-bucket-policy --bucket "$BUCKET" --policy "{
  \"Version\": \"2012-10-17\",
  \"Statement\": [{
    \"Effect\": \"Allow\", \"Principal\": \"*\",
    \"Action\": \"s3:GetObject\",
    \"Resource\": \"arn:aws:s3:::$BUCKET/*\"
  }]
}"

count=0
while IFS=$'\t' read -r image_id product_id file || [ -n "${image_id:-}" ]; do
  image_id="${image_id%$'\r'}"; product_id="${product_id%$'\r'}"; file="${file%$'\r'}"
  [[ -z "$image_id" || "$image_id" == \#* ]] && continue

  awslocal s3 cp "$SEED_DIR/products/$file" "s3://$BUCKET/products/$image_id.webp" \
    --content-type image/webp \
    --metadata "product-id=$product_id,source-file=$file" \
    --only-show-errors
  count=$((count + 1))
done < "$SEED_DIR/images.tsv"

echo "init-s3: $count imagens em s3://$BUCKET/products/"
