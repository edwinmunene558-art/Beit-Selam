import { useState } from 'react';
import { Check, Copy, Plus, SlidersHorizontal, X } from 'lucide-react';
import { Prospect } from '../types.ts';

interface ProspectCustomizerDrawerProps {
  open: boolean;
  onClose: () => void;
  prospects: Prospect[];
  activeProspect: Prospect;
  onSelectProspect: (slug: string) => void;
  onPreviewUpdate: (updated: Prospect) => void;
  onSaveToDatabase: (updated: Prospect) => Promise<void>;
  onCreateProspect: (payload: Partial<Prospect>) => Promise<void>;
  isOwner: boolean;
}

const ACCENT_PRESETS = [
  { label: 'Botanical Forest', hex: '#14532D' },
  { label: 'CBD Charcoal', hex: '#0F172A' },
  { label: 'Roasted Espresso', hex: '#7C2D12' },
  { label: 'Karen Indigo', hex: '#1E3A5F' },
  { label: 'Heritage Mahogany', hex: '#3F2E21' },
];

const HERO_IMAGE_OPTIONS = [
  { label: 'Garden Courtyard (Twilight)', url: '/src/assets/images/hero_garden_dining_1796657982263.jpg' },
  { label: 'Boutique Terrace & Pool', url: '/src/assets/images/gallery_boutique_terrace_1796657983222.jpg' },
  { label: 'Patisserie & Espresso Bar', url: '/src/assets/images/gallery_pastry_espresso_1796657983304.jpg' },
  { label: 'Artisan Brunch Table', url: '/src/assets/images/dish_artisan_brunch_1796657982624.jpg' },
];

export function ProspectCustomizerDrawer({
  open,
  onClose,
  prospects,
  activeProspect,
  onSelectProspect,
  onPreviewUpdate,
  onSaveToDatabase,
  onCreateProspect,
  isOwner,
}: ProspectCustomizerDrawerProps) {
  const [draft, setDraft] = useState<Prospect>(activeProspect);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [saving, setSaving] = useState(false);
  const [creatingNew, setCreatingNew] = useState(false);
  const [feedback, setFeedback] = useState('');

  if (!open) return null;

  const currentDraft = draft.slug === activeProspect.slug && !creatingNew ? activeProspect : draft;

  const handleFieldChange = <K extends keyof Prospect>(key: K, value: Prospect[K]) => {
    const next = { ...currentDraft, [key]: value };
    setDraft(next);
    if (!creatingNew) {
      onPreviewUpdate(next);
    }
  };

  const handleSelectPreset = (p: Prospect) => {
    setCreatingNew(false);
    setDraft(p);
    onSelectProspect(p.slug);
    setFeedback('');
  };

  const handleCopyShareLink = async () => {
    const shareUrl = `${window.location.origin}/?prospect=${encodeURIComponent(activeProspect.slug)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      setFeedback(`Share link: ${shareUrl}`);
    }
  };

  const handlePersist = async () => {
    setSaving(true);
    setFeedback('');
    try {
      if (creatingNew) {
        await onCreateProspect(draft);
        setCreatingNew(false);
        setFeedback('New prospect preset created and activated.');
      } else {
        await onSaveToDatabase(currentDraft);
        setFeedback('Prospect customization saved to database.');
      }
    } catch (err: any) {
      setFeedback(err?.message || 'Sign in to Owner Console to persist presets to PostgreSQL; live preview remains active.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]">
      <div className="w-full max-w-lg bg-white h-full overflow-y-auto border-l border-neutral-200 flex flex-col">
        <div className="px-6 py-5 border-b border-neutral-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="w-4 h-4 text-neutral-700" />
            <h2 className="text-lg font-semibold text-neutral-900">Prospect Customizer</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close prospect customizer"
            className="p-2 rounded-lg text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-8 flex-1">
          {/* Quick Switcher for Nairobi Campaign Prospects */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-neutral-500">
                Nairobi Pitch Presets · Instant Branding Switch
              </p>
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-700 hover:text-neutral-950 transition-colors whitespace-nowrap"
              >
                {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedUrl ? 'Link Copied' : 'Copy Prospect URL'}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2">
              {prospects.map((p) => {
                const isSelected = p.slug === activeProspect.slug && !creatingNew;
                return (
                  <button
                    key={p.slug}
                    type="button"
                    onClick={() => handleSelectPreset(p)}
                    className={`text-left px-4 py-3 rounded-lg border transition-colors flex items-center justify-between gap-3 ${
                      isSelected
                        ? 'border-neutral-900 bg-neutral-50'
                        : 'border-neutral-200 hover:border-neutral-300 bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-neutral-900 truncate">{p.name}</p>
                      <p className="text-xs text-neutral-500 truncate">
                        {p.neighborhood} · {p.phone}
                      </p>
                    </div>
                    <span
                      className="w-4 h-4 rounded-full shrink-0 border border-black/10"
                      style={{ backgroundColor: p.accentColor }}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>

            {isOwner && (
              <button
                type="button"
                onClick={() => {
                  setCreatingNew(true);
                  setDraft({
                    ...activeProspect,
                    slug: '',
                    name: '',
                    neighborhood: '',
                    address: '',
                    phone: '+254 ',
                    whatsapp: '254',
                    tagline: '',
                    heroHeadline: '',
                    heroSubheadline: '',
                  });
                }}
                className="w-full py-2.5 px-4 rounded-lg border border-dashed border-neutral-300 text-xs font-medium text-neutral-700 hover:border-neutral-500 hover:text-neutral-950 transition-colors inline-flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Add New Custom Prospect
              </button>
            )}
          </section>

          <hr className="border-neutral-200" />

          {/* Live Brand & Copy Customization Form */}
          <section className="space-y-4">
            <h3 className="text-sm font-semibold text-neutral-900">
              {creatingNew ? 'Create New Prospect Demo' : `Live Tailor: ${currentDraft.name}`}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-neutral-600">Venue Name</span>
                <input
                  type="text"
                  value={currentDraft.name}
                  onChange={(e) => handleFieldChange('name', e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 focus:outline-none focus:border-neutral-900"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-neutral-600">Category</span>
                <input
                  type="text"
                  value={currentDraft.category}
                  onChange={(e) => handleFieldChange('category', e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 focus:outline-none focus:border-neutral-900"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-neutral-600">Neighborhood</span>
                <input
                  type="text"
                  value={currentDraft.neighborhood}
                  onChange={(e) => handleFieldChange('neighborhood', e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 focus:outline-none focus:border-neutral-900"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-neutral-600">Phone / WhatsApp</span>
                <input
                  type="text"
                  value={currentDraft.phone}
                  onChange={(e) => {
                    handleFieldChange('phone', e.target.value);
                  }}
                  onBlur={(e) => handleFieldChange('whatsapp', e.target.value.replace(/[^0-9]/g, ''))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 focus:outline-none focus:border-neutral-900 tabular-nums"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-neutral-600">Hero Headline</span>
              <input
                type="text"
                value={currentDraft.heroHeadline}
                onChange={(e) => handleFieldChange('heroHeadline', e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 focus:outline-none focus:border-neutral-900"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-neutral-600">Hero Subheadline</span>
              <textarea
                rows={2}
                value={currentDraft.heroSubheadline}
                onChange={(e) => handleFieldChange('heroSubheadline', e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 focus:outline-none focus:border-neutral-900"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-neutral-600">Currency Display</span>
                <select
                  value={currentDraft.currency}
                  onChange={(e) => handleFieldChange('currency', e.target.value === 'USD' ? 'USD' : 'KES')}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 bg-white focus:outline-none focus:border-neutral-900"
                >
                  <option value="KES">Kenyan Shillings (KES)</option>
                  <option value="USD">US Dollars (USD)</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-neutral-600">Hero Photography</span>
                <select
                  value={currentDraft.heroImage}
                  onChange={(e) => handleFieldChange('heroImage', e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 bg-white focus:outline-none focus:border-neutral-900"
                >
                  {HERO_IMAGE_OPTIONS.map((opt) => (
                    <option key={opt.url} value={opt.url}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-medium text-neutral-600 block">Brand Accent Color</span>
              <div className="flex flex-wrap items-center gap-2">
                {ACCENT_PRESETS.map((preset) => (
                  <button
                    key={preset.hex}
                    type="button"
                    onClick={() => handleFieldChange('accentColor', preset.hex)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-2 transition-colors ${
                      currentDraft.accentColor.toLowerCase() === preset.hex.toLowerCase()
                        ? 'border-neutral-900 bg-neutral-100 text-neutral-900'
                        : 'border-neutral-200 text-neutral-600 hover:border-neutral-400'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: preset.hex }}
                      aria-hidden="true"
                    />
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {feedback && (
              <p className="text-xs text-neutral-700 bg-neutral-100 border border-neutral-200 rounded-lg px-3 py-2">
                {feedback}
              </p>
            )}
          </section>
        </div>

        <div className="px-6 py-4 border-t border-neutral-200 bg-neutral-50 flex items-center justify-between gap-3">
          <span className="text-xs text-neutral-500">
            {isOwner ? 'Owner sync enabled' : 'Live local preview active'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-neutral-700 hover:text-neutral-950 transition-colors"
            >
              Done
            </button>
            {isOwner && (
              <button
                type="button"
                disabled={saving}
                onClick={handlePersist}
                className="px-4 py-2 text-xs font-semibold text-white rounded-lg transition-opacity disabled:opacity-60 whitespace-nowrap"
                style={{ backgroundColor: currentDraft.accentColor }}
              >
                {saving ? 'Saving...' : creatingNew ? 'Create Preset' : 'Save Preset'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
