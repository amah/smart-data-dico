/** Git's name for no files at all: what there was before the first version. */
export const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

/** The comparison of the whole model between two versions. No `right` means the current files. */
export function comparisonLink(left: string, right = ''): string {
  return `/diff/logical?${new URLSearchParams({ service: '__all__', left, right })}`;
}
