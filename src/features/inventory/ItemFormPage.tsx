import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { addItem, countDesignsUsing, deleteItem, getItem, updateItem } from '../../data/items';
import { itemKinds, parseSize } from '../../domain/items';
import type { Item, ItemKind } from '../../domain/types';
import { ConfirmDelete } from '../../ui/ConfirmDelete';
import { useBlobUrl, useStoredImage } from '../../ui/ItemPhoto';
import { Missing } from '../../ui/Missing';
import { shrinkPhoto } from '../../ui/photo';
import { useLoaded } from '../../ui/useLoaded';
import { kindLabels } from '../../ui/labels';

const namePlaceholders: Record<ItemKind, string> = {
  flower: 'Pink garden rose',
  receptacle: 'Tall glass cylinder',
  foam: 'Standard brick',
};

export function AddItemPage() {
  return <ItemForm />;
}

export function EditItemPage() {
  const { itemId = '' } = useParams();
  const data = useLoaded(async () => {
    const item = await getItem(itemId);
    return item ? { item, designs: await countDesignsUsing(itemId) } : null;
  }, itemId);
  if (data === undefined) return null;
  if (data === null) return <Missing />;
  return <ItemForm key={data.item.id} item={data.item} designs={data.designs} />;
}

const countedAs: Record<ItemKind, string> = {
  flower: 'in stems',
  foam: 'in blocks',
  receptacle: 'as single pieces',
};

const sizeText = (size: number | undefined) => (size === undefined ? '' : String(size));

/** Adds a new item, or edits the one passed in. `designs` is how many designs use that item. */
function ItemForm({ item, designs = 0 }: { item?: Item; designs?: number }) {
  const navigate = useNavigate();
  const [kind, setKind] = useState<ItemKind>(item?.kind ?? 'flower');
  const [name, setName] = useState(item?.name ?? '');
  const [color, setColor] = useState(item?.details.color ?? '');
  const [width, setWidth] = useState(sizeText(item?.details.widthIn));
  const [height, setHeight] = useState(sizeText(item?.details.heightIn));
  const [depth, setDepth] = useState(sizeText(item?.details.depthIn));
  const [reusable, setReusable] = useState(item?.reusable ?? false);
  const [notes, setNotes] = useState(item?.details.notes ?? '');
  const [newPhoto, setNewPhoto] = useState<Blob | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const savedPhoto = useStoredImage(item?.photoId);
  const photoUrl = useBlobUrl(newPhoto ?? savedPhoto);
  const backPath = item ? `/inventory/${item.id}` : '/inventory';

  async function onPhotoPicked(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Clear the input so picking the same photo again still fires a change.
    event.target.value = '';
    if (!file) return;
    try {
      setNewPhoto(await shrinkPhoto(file));
      setError('');
    } catch {
      setError('That photo could not be read. Try taking it again.');
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (name.trim() === '') {
      setError('Give the item a name.');
      return;
    }
    const details = {
      color: kind === 'flower' ? color.trim() || undefined : undefined,
      widthIn: parseSize(width),
      heightIn: parseSize(height),
      depthIn: kind === 'foam' ? parseSize(depth) : undefined,
      notes: notes.trim() || undefined,
    };
    setSaving(true);
    try {
      if (item) {
        await updateItem(item.id, { kind, name, reusable, details, photo: newPhoto ?? undefined });
      } else {
        await addItem({ kind, name, reusable, details, photo: newPhoto ?? undefined });
      }
      navigate(backPath);
    } catch {
      setError('The item could not be saved. Your details are still here; try again.');
      setSaving(false);
    }
  }

  return (
    <form className="form" onSubmit={onSubmit} noValidate>
      <div className="page-head">
        <h1>{item ? 'Edit item' : 'Add item'}</h1>
        <Link to={backPath} className="link">
          Cancel
        </Link>
      </div>

      <div className="segmented" role="radiogroup" aria-label="Item type">
        {itemKinds.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            className={kind === k ? 'segment selected' : 'segment'}
            onClick={() => setKind(k)}
          >
            {kindLabels[k].one}
          </button>
        ))}
      </div>
      {item && kind !== item.kind && (
        <p className="hint">
          Its purchases are kept and will be counted {countedAs[kind]}.
        </p>
      )}

      <label className="photo-picker">
        {photoUrl ? <img src={photoUrl} alt="Item photo" /> : <span>Take photo</span>}
        <input type="file" accept="image/*" capture="environment" onChange={onPhotoPicked} hidden />
      </label>
      {photoUrl && <p className="hint center">Tap the photo to retake it.</p>}

      <label className="field">
        <span>Name</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={namePlaceholders[kind]}
          autoComplete="off"
        />
      </label>

      {kind === 'flower' && (
        <label className="field">
          <span>Color</span>
          <input value={color} onChange={(e) => setColor(e.target.value)} autoComplete="off" />
        </label>
      )}

      <div className="field-row">
        <SizeField label="Width (in)" value={width} onChange={setWidth} />
        <SizeField label="Height (in)" value={height} onChange={setHeight} />
        {kind === 'foam' && <SizeField label="Depth (in)" value={depth} onChange={setDepth} />}
      </div>
      <p className="hint">
        Optional. {kind === 'flower' ? 'For a flower, height is the whole stem as pictured. ' : ''}
        Items with a size are drawn to scale in your designs.
      </p>

      {kind === 'receptacle' && (
        <label className="check">
          <input
            type="checkbox"
            checked={reusable}
            onChange={(e) => setReusable(e.target.checked)}
          />
          <span>Reusable: I get it back after the arrangement</span>
        </label>
      )}

      <label className="field">
        <span>Notes</span>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
      </label>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <button type="submit" className="button primary" disabled={saving}>
        {saving ? 'Saving…' : item ? 'Save changes' : 'Save item'}
      </button>

      {item && (
        <ConfirmDelete
          label="Delete item"
          warning={
            `Delete ${item.name}? Its photo and purchase history are deleted too.` +
            (designs > 0
              ? ` It is also taken out of ${designs} ${designs === 1 ? 'design' : 'designs'}.`
              : '') +
            ' This cannot be undone.'
          }
          onConfirm={async () => {
            await deleteItem(item.id);
            navigate('/inventory', { replace: true });
          }}
        />
      )}
    </form>
  );
}

function SizeField(props: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="field">
      <span>{props.label}</span>
      <input
        type="number"
        inputMode="decimal"
        min="0"
        step="any"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </label>
  );
}
