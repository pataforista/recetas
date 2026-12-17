# Fuentes de recetas: qué se puede reutilizar

Revisión de diciembre de 2026. Las recetas de `data/recipes.js` están escritas para
este proyecto; no se copió texto de ninguna de estas fuentes. Antes de importar algo,
revisar la licencia: "gratis para descargar" no significa "libre para copiar".

| Fuente | Qué ofrece | Licencia o condición | Uso recomendado |
|---|---|---|---|
| [Recetarios de vidasaludable.gob.mx](https://vidasaludable.gob.mx/storage/recursos/recetarios/Recetario-Regional-2025_SecretariaDeSalud.pdf) (Secretaría de Salud, DIF, recetarios estatales) | Recetas regionales y escolares en PDF | Publicación oficial; no se encontró una licencia abierta explícita en los PDF | Inspiración y referencia de platillos regionales; pedir permiso o citar antes de copiar texto |
| [Recetario saludable para escuelas primarias](https://www.unicef.org/mexico/informes/recetario-saludable-para-escuelas-primarias) (UNICEF / INSP) | Recetas saludables con porciones | Sin licencia abierta confirmada | Referencia de porciones y combinaciones saludables |
| [Platillo Sabio, Profeco 2022](https://www.gob.mx/cms/uploads/attachment/file/785136/PLATILLO_SABIO_PROFECO_2022.pdf) | Recetas económicas | Publicación oficial, sin licencia abierta explícita | Referencia |
| [somosnlp/RecetasDeLaAbuela](https://huggingface.co/datasets/somosnlp/RecetasDeLaAbuela) (Hugging Face, ~20 000 recetas en español) | Ingredientes, pasos, país, tiempo | Etiqueta *openrail*, pero el contenido proviene de blogs de cocina (p. ej. mexicoenmicocina.com) | **No copiar pasos ni descripciones**: la etiqueta del dataset no da derechos sobre el texto de los blogs. Útil solo para contrastar proporciones |
| [Frorozcol/recetas-cocina](https://huggingface.co/datasets/Frorozcol/recetas-cocina) / [iXrst/RecetasSomosNLP](https://huggingface.co/datasets/iXrst/RecetasSomosNLP) | Recetas extraídas de sitios web | Etiquetas MIT / Apache sobre contenido de terceros | Mismo criterio: no copiar texto |
| Colecciones históricas de la [biblioteca de UC San Diego](https://library.ucsd.edu/dc/object/bb42437077) | Recetarios mexicanos manuscritos (1879–1960) | Dominio público (EE. UU.) | Se pueden transcribir y adaptar; requieren trabajo manual |

## Criterio para agregar recetas

- Solo platillos reales y conocidos; nada de fusiones que no se cocinen en una casa.
- Ingredientes, tiempos y temperaturas coherentes entre sí.
- Pasos escritos con palabras propias. Las listas de ingredientes y cantidades son
  hechos; el texto de los pasos de otra fuente no se copia.
- Validar con `node scripts/add_new_recipes.mjs` (ids únicos, ingredientes existentes,
  valores de perfil válidos) y `node scripts/apply_amounts.mjs` (toda receta con
  cantidad para cada ingrediente necesario).
