# jieba word frequencies

`dict.txt.small` from [jieba](https://github.com/fxsjy/jieba) (`extra_dict/dict.txt.small`), commit
`67fa2e36e72f69d9134b8a1037b83fbb070b9775`, unmodified. MIT License (see `LICENSE`).

One word per line: word, frequency, part of speech. `scripts/build-data.mjs` uses the frequencies to
split example sentences into words (most probable split, as jieba does).
