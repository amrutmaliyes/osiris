import { readDirectory } from '@/native/directory';
import { getActiveContentPath } from '@/utils/database';

import { CONTENT_SECTIONS, normalizeSectionName as normalize, type ContentSection } from '@/utils/contentFolder';

export { CONTENT_SECTIONS, type ContentSection };

const withSlash = (uri: string) => (uri.endsWith('/') ? uri : `${uri}/`);

/** Which section each subfolder of `rootUri` belongs to. */
export const findSectionFolders = async (rootUri: string) => {
  const children = await readDirectory(withSlash(rootUri));
  const found: Partial<Record<ContentSection, string>> = {};
  for (const child of children) {
    if (!child.isDirectory) continue;
    const name = normalize(child.name);
    const section = (Object.keys(CONTENT_SECTIONS) as ContentSection[]).find((s) =>
      (CONTENT_SECTIONS[s] as readonly string[]).includes(name)
    );
    if (section && !found[section]) found[section] = withSlash(child.uri);
  }
  return found;
};

/**
 * Folder a tab browses offline, or null when the picked folder has none for it.
 * A picked folder with no section subfolders at all is treated as Explore's content
 * (how devices were set up before sections existed).
 */
export const resolveSectionRoot = async (section: ContentSection): Promise<string | null> => {
  const root = (await getActiveContentPath())?.path;
  if (!root) return null;
  const found = await findSectionFolders(root);
  if (found[section]) return found[section]!;
  return section === 'content' && Object.keys(found).length === 0 ? withSlash(root) : null;
};
