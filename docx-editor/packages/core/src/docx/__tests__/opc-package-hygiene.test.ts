/*
 * Copyright (c) 2026 Casual Office. All rights reserved.
 */

/**
 * What Microsoft Word requires of the package itself, beyond valid XML.
 *
 * Two defects made Word refuse a .docx that LibreOffice, OnlyOffice and
 * this editor all opened: ZIP items for directories (not OPC parts), and
 * core-property dates carrying milliseconds. Both are asserted on the
 * bytes a save produces.
 */

import { describe, test, expect } from 'bun:test';
import JSZip from 'jszip';
import { createDocx, repackDocx, updateCoreProperties } from '../rezip';
import { applyCorePropertiesToXml, toW3CDTF } from '../corePropertiesParser';
import { createEmptyDocument } from '../../utils/createDocument';

const WHOLE_SECONDS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

function folderEntries(zip: JSZip): string[] {
  return Object.keys(zip.files).filter((name) => zip.files[name].dir);
}

async function coreDates(zip: JSZip): Promise<string[]> {
  const core = await zip.file('docProps/core.xml')!.async('text');
  return [...core.matchAll(/<dcterms:(?:created|modified)[^>]*>([^<]+)</g)].map((m) => m[1]);
}

describe('toW3CDTF', () => {
  test('drops the milliseconds and keeps the instant', () => {
    expect(toW3CDTF(new Date('2026-11-07T17:19:16.421Z'))).toBe('2026-11-07T17:19:16Z');
    expect(toW3CDTF(new Date('2026-11-07T17:19:16.000Z'))).toBe('2026-11-07T17:19:16Z');
  });
});

describe('core properties are dated to the second', () => {
  test('applyCorePropertiesToXml', () => {
    const xml = '<cp:coreProperties></cp:coreProperties>';
    const out = applyCorePropertiesToXml(xml, { created: new Date('2026-11-07T17:19:16.421Z') });
    expect(out).toContain('>2026-11-07T17:19:16Z</dcterms:created>');
  });

  test('updateCoreProperties', () => {
    const xml =
      '<cp:coreProperties><dcterms:modified xsi:type="dcterms:W3CDTF">2020-01-01T00:00:00Z</dcterms:modified></cp:coreProperties>';
    const out = updateCoreProperties(xml, { updateModifiedDate: true });
    const date = /<dcterms:modified[^>]*>([^<]+)</.exec(out)?.[1] ?? '';
    expect(date).toMatch(WHOLE_SECONDS);
    expect(date).not.toBe('2020-01-01T00:00:00Z');
  });

  test('a new document', async () => {
    const zip = await JSZip.loadAsync(await createDocx(createEmptyDocument()));
    const dates = await coreDates(zip);
    expect(dates).toHaveLength(2);
    for (const date of dates) expect(date).toMatch(WHOLE_SECONDS);
  });
});

describe('a saved package holds parts only', () => {
  test('a new document has no folder entries', async () => {
    const zip = await JSZip.loadAsync(await createDocx(createEmptyDocument()));
    expect(folderEntries(zip)).toEqual([]);
    // Still a whole package: the parts sit at their full paths.
    expect(Object.keys(zip.files)[0]).toBe('[Content_Types].xml');
    expect(zip.file('word/_rels/document.xml.rels')).not.toBeNull();
    expect(zip.file('docProps/core.xml')).not.toBeNull();
  });

  test('folder entries of the source package are not carried through a repack', async () => {
    // A package as an older build of this editor wrote it: same parts,
    // plus an explicit item per directory.
    const source = await JSZip.loadAsync(await createDocx(createEmptyDocument()));
    for (const folder of ['_rels', 'word', 'word/_rels', 'docProps']) source.folder(folder);
    const withFolders = await source.generateAsync({ type: 'arraybuffer' });
    expect(folderEntries(await JSZip.loadAsync(withFolders)).length).toBeGreaterThan(0);

    const doc = createEmptyDocument();
    doc.originalBuffer = withFolders;
    const repacked = await JSZip.loadAsync(await repackDocx(doc));

    expect(folderEntries(repacked)).toEqual([]);
    expect(repacked.file('word/document.xml')).not.toBeNull();
    for (const date of await coreDates(repacked)) expect(date).toMatch(WHOLE_SECONDS);
  });
});
