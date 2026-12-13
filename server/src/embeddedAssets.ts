export interface EmbeddedAsset {
  contentType: string;
  content: string;
}

export const embeddedAssets: Record<string, EmbeddedAsset> = {};
