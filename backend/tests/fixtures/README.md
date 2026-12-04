# Fixtures de imagens dos testes de upload

Arquivos de imagem **reais** (64x48 px), gerados por encoders de verdade e conferidos por decodificadores independentes — não são buffers fabricados à mão.

| Arquivo | Como foi gerado |
|---|---|
| `valid.png` | Pillow, PNG RGBA 8 bits, `optimize=True` |
| `valid-interlaced.png` | ImageMagick (`convert -interlace PNG`), PNG entrelaçado Adam7 |
| `valid.jpg` | Pillow, JPEG baseline, qualidade 85, subamostragem 4:2:0 |
| `valid-progressive.jpg` | Pillow, JPEG progressivo |
| `valid.webp` | Pillow, WebP com perdas (VP8), qualidade 80 |
| `valid-lossless.webp` | Pillow, WebP sem perdas (VP8L) |

Os arquivos **inválidos** usados nos testes NÃO ficam armazenados: `upload.test.ts` os fabrica a partir
destes arquivos reais (truncando, removendo o chunk final, corrompendo bytes e recalculando CRCs quando
o objetivo é testar uma camada mais profunda). Assim cada caso inválido é um arquivo real alterado de
forma explícita e legível no código do teste.
