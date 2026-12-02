// Assigning even the same data attribute notifies DOM observers and invalidates style.
export function setDatasetValue(dataset, key, value) {
  if (dataset[key] !== value) dataset[key] = value;
}
