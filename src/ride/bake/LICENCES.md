# what these people are made from

| what | from | licence | in this repo |
| --- | --- | --- | --- |
| body: base mesh, 114 shape targets | [MakeHuman](https://github.com/makehumancommunity/makehuman) `makehuman/data`, commit a8bc2d5 | CC0 1.0 | only as finished figures |
| skeleton and skin weights | the same, `rigs/default.mhskel`, `rigs/default_weights.mhw` | CC0 1.0 | no |
| clothes, hair, hats, beards, props, postures, faces | made here, in this folder | the repo's | yes |
| mesh simplifier | [meshoptimizer](https://github.com/zeux/meshoptimizer) 1.3 | MIT | no: a dev dependency, not in anything shipped |

Every MakeHuman file the pipeline reads says "explicitly released as CC0 in september 2020" (or
`"license": "CC0"`) in its own header. `bun fetch.ts --check` opens each one and stops if it doesn't.

MakeHuman's program is AGPL. None of its code is used or copied here: the loader, skinning and body
arithmetic were written from the data format. None of the clothes or hair people have made for MakeHuman
are used, because their licences vary from file to file.

Nobody was scanned or photographed, and no picture, motion capture or generated image was used.
