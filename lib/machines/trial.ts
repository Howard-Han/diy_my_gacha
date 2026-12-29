/** 試抽專用：依剩餘數量加權選出一個獎項的索引；正式抽獎只由資料庫決定。 */
export function pickPrize(remaining: number[], random: number): number | null {
  const total = remaining.reduce((sum, count) => sum + count, 0);
  if (total <= 0) return null;
  let position = Math.floor(random * total);
  for (const [index, count] of remaining.entries()) {
    if (position < count) return index;
    position -= count;
  }
  return null;
}
