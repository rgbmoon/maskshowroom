const GROUP = 16
const BLOCK_BYTES_MAX = 8192
const BLOCK_ELEMENTS_MAX = 256
const TAIL_BYTES_MIN = 32
/** Все четыре группы заголовка: байты записаны как есть. */
const RAW_GROUPS = 0xff

/** Кодирует вершины по EXT_meshopt_compression, режим ATTRIBUTES. Не сжимает: тестам нужен формат, а не размер. */
export const encodeAttributes = (data: Uint8Array, stride: number): Uint8Array => {
  const count = data.length / stride
  const blockSize = Math.min(Math.floor(BLOCK_BYTES_MAX / stride / GROUP) * GROUP, BLOCK_ELEMENTS_MAX)
  const output = [0xa0]

  for (let start = 0; start < count; start += blockSize) {
    const size = Math.min(blockSize, count - start)
    const groups = Math.ceil(size / GROUP)

    for (let byte = 0; byte < stride; byte++) {
      for (let i = 0; i < Math.ceil(groups / 4); i++) output.push(RAW_GROUPS)
      for (let i = 0; i < groups * GROUP; i++) {
        const element = start + i
        // Первый элемент файла отсчитывается от себя самого, он лежит в хвосте
        const previous = data[Math.max(0, element - 1) * stride + byte]
        output.push(i < size ? zigzag(data[element * stride + byte] - previous) : 0)
      }
    }
  }

  const padding = Math.max(0, TAIL_BYTES_MIN - stride)
  return Uint8Array.from([...output, ...new Uint8Array(padding), ...data.subarray(0, stride)])
}

const zigzag = (delta: number): number => {
  const signed = (delta << 24) >> 24
  return ((signed << 1) ^ (signed >> 7)) & 0xff
}
