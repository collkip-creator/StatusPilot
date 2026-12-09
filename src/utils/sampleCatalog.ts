import {
  saveAssociations,
  saveFolder,
  saveMediaBlob,
  saveMediaItem,
} from '../db/database';
import {
  Folder,
  MediaFolderAssociation,
  MediaItem,
} from '../types/statuspilot';
import { computeFileHash, generateThumbnail } from './media';

interface SampleDefinition {
  assetPath: string;
  fileName: string;
  name: string;
  price: string;
  description: string;
  caption: string;
  tags: string[];
  folderName: string;
  priority: 'normal' | 'high' | 'urgent';
}

const SAMPLES: SampleDefinition[] = [
  {
    assetPath: '/src/assets/images/sample_denim_trousers_1796831426480.jpg',
    fileName: 'tailored_indigo_denim_trousers.jpg',
    name: 'Tailored Indigo Denim Trousers',
    price: '$48',
    description: 'Slim-fit raw indigo selvedge denim trousers, sizes 28-36 in stock.',
    caption: 'Fresh restock: Tailored Indigo Denim Trousers ($48). Sizes 28-36 ready for same-day dispatch. Reply to order!',
    tags: ['trousers', 'denim', 'menswear'],
    folderName: 'Trousers',
    priority: 'high',
  },
  {
    assetPath: '/src/assets/images/sample_leather_sneakers_1796831424895.jpg',
    fileName: 'navy_white_leather_sneakers.jpg',
    name: 'Minimalist Leather Sneakers',
    price: '$75',
    description: 'Full-grain white and navy leather court sneakers with cushioned sole.',
    caption: 'Step up your daily rotation: Minimalist Leather Sneakers ($75). Limited sizes left — DM to reserve yours.',
    tags: ['shoes', 'sneakers', 'footwear'],
    folderName: 'Shoes',
    priority: 'high',
  },
  {
    assetPath: '/src/assets/images/sample_summer_dress_1796831425638.jpg',
    fileName: 'terracotta_linen_midi_dress.jpg',
    name: 'Terracotta & Cream Linen Dress',
    price: '$64',
    description: 'Breathable two-tone linen midi dress with belted waist.',
    caption: 'New Arrival: Terracotta & Cream Linen Midi Dress ($64). Lightweight & tailored for weekend wear.',
    tags: ['dresses', 'linen', 'womenswear'],
    folderName: 'Dresses',
    priority: 'normal',
  },
  {
    assetPath: '/src/assets/images/sample_wireless_earbuds_1796831426286.jpg',
    fileName: 'aurora_slate_wireless_earbuds.jpg',
    name: 'Aurora Slate Wireless Earbuds',
    price: '$59',
    description: 'Active noise-cancelling Bluetooth earbuds with 30-hour USB-C case.',
    caption: 'Crystal-clear calls & 30h battery: Aurora Slate Wireless Earbuds ($59). Delivery available today!',
    tags: ['electronics', 'audio', 'gadgets'],
    folderName: 'Priority Products',
    priority: 'urgent',
  },
];

export async function loadSampleCatalog(
  existingFolders: Folder[],
  existingAssociations: MediaFolderAssociation[],
): Promise<{
  folders: Folder[];
  items: MediaItem[];
  associations: MediaFolderAssociation[];
}> {
  const folders = [...existingFolders];
  const folderMap = new Map(folders.map((f) => [f.name.toLowerCase(), f]));

  const ensureFolder = async (name: string, allocation: number): Promise<Folder> => {
    const existing = folderMap.get(name.toLowerCase());
    if (existing) return existing;
    const created: Folder = {
      id: `folder-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}`,
      name,
      parentFolderId: null,
      priority: folders.length + 1,
      dailyAllocation: allocation,
      isActive: true,
      alwaysEligible: false,
      createdAt: Date.now(),
    };
    folders.push(created);
    folderMap.set(name.toLowerCase(), created);
    await saveFolder(created);
    return created;
  };

  const priorityFolder = await ensureFolder('Priority Products', 3);
  await ensureFolder('New Arrivals', 3);
  await ensureFolder('Trousers', 2);
  await ensureFolder('Shoes', 2);
  await ensureFolder('Dresses', 1);

  const createdItems: MediaItem[] = [];
  const nextAssociations = [...existingAssociations];

  for (let i = 0; i < SAMPLES.length; i++) {
    const sample = SAMPLES[i];
    const response = await fetch(sample.assetPath);
    if (!response.ok) continue;
    const blob = await response.blob();
    const fileHash = await computeFileHash(blob);
    const thumbnailDataUrl = await generateThumbnail(blob, 'image');
    const id = `sample-media-${Date.now()}-${i}`;

    const item: MediaItem = {
      id,
      fileName: sample.fileName,
      mimeType: blob.type || 'image/jpeg',
      fileSize: blob.size,
      fileHash,
      mediaType: 'image',
      name: sample.name,
      description: sample.description,
      price: sample.price,
      caption: sample.caption,
      tags: sample.tags,
      priority: sample.priority,
      temporaryPriorityUntil: null,
      availabilityStatus: 'available',
      lastPublishedAt: null,
      publicationCount: 0,
      cooldownDays: 5,
      isSample: true,
      createdAt: Date.now() + i,
    };

    await saveMediaItem(item);
    await saveMediaBlob({ id, blob, thumbnailDataUrl });
    createdItems.push(item);

    const targetFolder = await ensureFolder(sample.folderName, 2);
    nextAssociations.push({
      id: `assoc-${id}-${targetFolder.id}`,
      mediaItemId: id,
      folderId: targetFolder.id,
    });
    if (sample.priority === 'urgent' && targetFolder.id !== priorityFolder.id) {
      nextAssociations.push({
        id: `assoc-${id}-${priorityFolder.id}`,
        mediaItemId: id,
        folderId: priorityFolder.id,
      });
    }
  }

  await saveAssociations(nextAssociations);

  return {
    folders: folders.sort((a, b) => a.priority - b.priority),
    items: createdItems,
    associations: nextAssociations,
  };
}
