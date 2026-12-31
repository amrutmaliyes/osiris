// Content files carry their category in the name ("Plants_Textbook.pdf", "Ch 3 Animated.mp4").
// The category is already shown by where the file sits, so every screen drops it — plus the
// extension — and shows what's left: "Plants", "Ch 3".
const CATEGORY_WORDS = /[\s_-]*(animated|keypoints|assessment|textbook|activities)/gi;

export const fileDisplayName = (fileName: string): string => {
  const base = fileName.replace(/\.[^/.]+$/, '');
  const cleaned = base
    .replace(/\./g, ' ')
    .replace(CATEGORY_WORDS, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s_-]+|[\s_-]+$/g, '');
  // A name that is nothing but a category word ("Textbook.pdf") keeps it rather than going blank.
  return cleaned || base;
};
