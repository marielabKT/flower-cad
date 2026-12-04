export type ItemKind = 'flower' | 'receptacle' | 'foam';

/** What one unit of stock is: a flower stem, a foam block, or a single receptacle. */
export type Unit = 'stem' | 'block' | 'each';

/** Sizes are in inches. */
export interface ItemDetails {
  color?: string;
  widthIn?: number;
  heightIn?: number;
  depthIn?: number;
  notes?: string;
}

export interface Item {
  id: string;
  kind: ItemKind;
  name: string;
  unit: Unit;
  photoId?: string;
  cutoutId?: string;
  details: ItemDetails;
  /** A receptacle that comes back after use, so its cost can be left out of an arrangement. */
  reusable: boolean;
  createdAt: string;
}

/** Entered the way it is bought: 3 bunches of 10 stems at $12.00 per bunch, 8.25% tax. */
export interface Purchase {
  id: string;
  itemId: string;
  date: string;
  supplier?: string;
  packs: number;
  unitsPerPack: number;
  pricePerPackCents: number;
  taxRatePercent: number;
  /** When the record was entered, to order purchases made on the same date. */
  createdAt: string;
}

/** The sides an arrangement is designed from. Each has its own canvas. */
export type DesignView = 'front' | 'top' | 'left' | 'right' | 'back';

/** One thing placed on the design canvas. */
export interface Piece {
  id: string;
  itemId: string;
  /** Which side of the arrangement this piece is drawn on. Missing means the front. */
  view?: DesignView;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  layer: number;
  /** Part of a unit used, for a cut foam block (0.5, 0.25). A missing value means a whole unit. */
  fraction?: number;
}

/** Material used in an arrangement but not drawn on any view, such as greenery or filler. */
export interface Extra {
  id: string;
  itemId: string;
  quantity: number;
}

export interface Arrangement {
  id: string;
  name: string;
  pieces: Piece[];
  /** Missing means none. */
  extras?: Extra[];
  thumbnailId?: string;
  /** Reusable receptacles count toward this arrangement's cost. */
  includeReusable: boolean;
  createdAt: string;
  updatedAt: string;
  /** Empty while it is only a design; set when the arrangement was actually made. */
  madeAt?: string;
}

/** Stock taken by a made arrangement, with the unit cost frozen at that moment. */
export interface Usage {
  id: string;
  arrangementId: string;
  itemId: string;
  quantity: number;
  /** Null when the item had no purchases, so its cost was unknown. */
  unitCostCents: number | null;
  date: string;
}

export interface StoredImage {
  id: string;
  blob: Blob;
}
