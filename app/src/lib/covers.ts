import type { ImageSourcePropType } from 'react-native';

/**
 * Book cover pictures, by book id (assets/covers/<id>.jpg).
 * Written by scripts/covers.py from the owner's cover photos: do not edit by hand.
 */
const COVERS: Record<string, ImageSourcePropType> = {
};

export function bookCover(bookId: string | undefined): ImageSourcePropType | undefined {
  return bookId ? COVERS[bookId] : undefined;
}
