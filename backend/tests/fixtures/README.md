# Fixtures de imagens dos testes de upload

Arquivos de imagem **reais** (os `valid*` têm 64 × 48 px), gerados por encoders de verdade e conferidos por decodificadores independentes — não são buffers fabricados à mão.

| Arquivo | Como foi gerado |
|---|---|
| `valid.png` | Pillow, PNG RGBA 8 bits, `optimize=True` |
| `valid-interlaced.png` | ImageMagick (`convert -interlace PNG`), PNG entrelaçado Adam7 |
| `valid.jpg` | Pillow, JPEG baseline, qualidade 85, subamostragem 4:2:0 |
| `valid-progressive.jpg` | Pillow, JPEG progressivo |
| `valid.webp` | Pillow, WebP com perdas (VP8), qualidade 80 |
| `valid-lossless.webp` | Pillow, WebP sem perdas (VP8L) |
| `mp25-abaixo.{png,jpg,webp}` | Pillow, 5000 × 4999 px (24.995.000 px), tons de cinza: **abaixo** do limite de 25 MP |
| `mp25-limite.{png,jpg,webp}` | Pillow, 5000 × 5000 px (exatamente 25.000.000 px): **no** limite, deve ser aceito |
| `mp25-acima.{png,jpg,webp}` | Pillow, 5000 × 5001 px (25.005.000 px): **acima** do limite, deve ser recusado |

Os arquivos **inválidos** usados nos testes NÃO ficam armazenados: `upload.test.ts` os fabrica a partir
destes arquivos reais (truncando, removendo o chunk final, corrompendo bytes e recalculando CRCs quando
o objetivo é testar uma camada mais profunda). Assim cada caso inválido é um arquivo real alterado de
forma explícita e legível no código do teste.
