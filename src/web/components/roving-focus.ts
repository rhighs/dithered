export function nextIndex(key: string, index: number, count: number, columns = 1): number | null {
  switch (key) {
    case "ArrowRight":
      return (index + 1) % count;
    case "ArrowLeft":
      return (index - 1 + count) % count;
    case "ArrowDown":
      return index + columns < count ? index + columns : index % columns;
    case "ArrowUp":
      return index >= columns ? index - columns : count - 1 - ((count - 1 - index) % columns);
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}
