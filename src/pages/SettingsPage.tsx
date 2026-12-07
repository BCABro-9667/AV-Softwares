import React, { useEffect, useState } from 'react';
import { Save, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { SkeletonRows } from '../components/common/CommonUI';
import { LineInput, LineSelect, LineTextarea } from '../components/form/LineFields';
import {
  apiRequest,
  cachedApiRequest,
  getCachedApiData,
  invalidateApiCache,
  setCachedApiData,
  triggerBackgroundSync,
} from '../lib/api';
import { OFFICIAL_LOGO_URL } from '../lib/brand';
import { getStateCode, INDIAN_STATES } from '../lib/indian-states';
import type { SettingsData } from '../schemas/index';

interface SettingsPageProps {
  onThemeChange: (theme: 'light' | 'dark') => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ onThemeChange }) => {
  const [settings, setSettings] = useState<SettingsData | null>(() =>
    getCachedApiData<SettingsData>('/api/settings'),
  );
  const [loading, setLoading] = useState<boolean>(() => !getCachedApiData('/api/settings'));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    const hasCached = Boolean(getCachedApiData('/api/settings'));
    cachedApiRequest<SettingsData>('/api/settings', {
      onData: (data) => {
        if (active) {
          setSettings(data);
          setLoading(false);
        }
      },
    })
      .catch((err) => {
        if (active && !hasCached) toast.error(err.message || 'Failed to load settings');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleImageUpload = async (
    file: File | undefined,
    target: 'logoUrl' | 'signatureUrl' | 'paymentQrUrl',
  ) => {
    if (!file || !settings) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      toast.error('Upload a PNG, JPEG, or WebP image');
      return;
    }
    if (file.size > 1.2 * 1024 * 1024) {
      toast.error('Image must be smaller than 1.2 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await apiRequest<{ url: string }>('/api/upload', {
          method: 'POST',
          body: JSON.stringify({ dataUrl: reader.result, folder: 'assets' }),
        });
        setSettings((prev) => (prev ? { ...prev, [target]: res.url } : prev));
        toast.success(
          target === 'logoUrl'
            ? 'Logo uploaded'
            : target === 'signatureUrl'
              ? 'Signature uploaded'
              : 'Payment QR uploaded',
        );
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Upload failed');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      const updated = await apiRequest<SettingsData>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      setSettings(updated);
      setCachedApiData('/api/settings', updated);
      invalidateApiCache(['/api/settings']);
      void triggerBackgroundSync();
      if (updated.theme === 'dark' || updated.theme === 'light') {
        onThemeChange(updated.theme);
      } else {
        const prefersDark =
          typeof window !== 'undefined' &&
          window.matchMedia('(prefers-color-scheme: dark)').matches;
        onThemeChange(prefersDark ? 'dark' : 'light');
      }
      toast.success('Settings saved');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !settings) return <SkeletonRows rows={8} cols={3} />;

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))] mt-1">
            Brand identity, GST configuration, bank/UPI details, numbering, and defaults.
          </p>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] rounded-xl hover:opacity-90 whitespace-nowrap self-start sm:self-auto disabled:opacity-50"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? 'Saving...' : 'Save Settings'}</span>
        </button>
      </div>

      {/* Owner Profile */}
      <section className="rounded-2xl p-6 bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/50 space-y-4">
        <h2 className="text-sm font-semibold">Owner & Brand Profile</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <LineInput
            label="Brand Name"
            value={settings.profile.brandName}
            onChange={(e) =>
              setSettings({
                ...settings,
                profile: { ...settings.profile, brandName: e.target.value },
              })
            }
            required
          />
          <LineInput
            label="Owner Name"
            value={settings.profile.name}
            onChange={(e) =>
              setSettings({
                ...settings,
                profile: { ...settings.profile, name: e.target.value },
              })
            }
            required
          />
          <LineInput
            label="Designation"
            value={settings.profile.designation}
            onChange={(e) =>
              setSettings({
                ...settings,
                profile: { ...settings.profile, designation: e.target.value },
              })
            }
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <LineInput
            label="Mobile"
            value={settings.profile.mobile}
            onChange={(e) =>
              setSettings({
                ...settings,
                profile: { ...settings.profile, mobile: e.target.value },
              })
            }
          />
          <LineInput
            label="Email"
            type="email"
            value={settings.profile.email}
            onChange={(e) =>
              setSettings({
                ...settings,
                profile: { ...settings.profile, email: e.target.value },
              })
            }
            required
          />
          <LineInput
            label="Website"
            value={settings.profile.website}
            onChange={(e) =>
              setSettings({
                ...settings,
                profile: { ...settings.profile, website: e.target.value },
              })
            }
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <LineInput
              label="Office Address"
              value={settings.profile.address}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  profile: { ...settings.profile, address: e.target.value },
                })
              }
            />
          </div>
          <LineSelect
            label="Home State (GST Origin)"
            value={settings.profile.state}
            onChange={(e) => {
              const st = e.target.value;
              setSettings({
                ...settings,
                profile: { ...settings.profile, state: st },
                gst: { ...settings.gst, stateCode: getStateCode(st) || settings.gst.stateCode },
              });
            }}
            options={INDIAN_STATES.map((s) => ({ value: s.name, label: `${s.name} (${s.code})` }))}
          />
        </div>

        {/* Logo & Signature Upload */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-3 border-t border-[hsl(var(--border))]">
          <div>
            <p className="text-xs font-medium text-[hsl(var(--muted-foreground))] mb-2">
              Brand Logo (PNG/JPG)
            </p>
            <div className="flex items-center gap-4">
              <img
                src={settings.logoUrl || OFFICIAL_LOGO_URL}
                alt="Brand Logo"
                referrerPolicy="no-referrer"
                className="w-16 h-14 object-contain border border-[hsl(var(--border))] rounded-xl p-1.5 bg-white"
              />
              <div className="space-y-1">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[hsl(var(--border))] rounded cursor-pointer hover:bg-[hsl(var(--surface))]">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Custom Logo</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => handleImageUpload(e.target.files?.[0], 'logoUrl')}
                  />
                </label>
                {settings.logoUrl && (
                  <button
                    type="button"
                    onClick={() => setSettings({ ...settings, logoUrl: '' })}
                    className="block text-[11px] text-red-600 hover:underline"
                  >
                    Reset to official logo
                  </button>
                )}
              </div>
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-[hsl(var(--muted-foreground))] mb-2">
              Authorized Signature (PNG/JPG)
            </p>
            <div className="flex items-center gap-4">
              {settings.signatureUrl ? (
                <img
                  src={settings.signatureUrl}
                  alt="Signature"
                  referrerPolicy="no-referrer"
                  className="h-14 max-w-[140px] object-contain border border-[hsl(var(--border))] rounded p-1 bg-white"
                />
              ) : (
                <div className="h-14 w-32 border border-dashed border-[hsl(var(--border))] rounded flex items-center justify-center text-[11px] text-[hsl(var(--muted-foreground))]">
                  Text signature
                </div>
              )}
              <div className="space-y-1">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[hsl(var(--border))] rounded cursor-pointer hover:bg-[hsl(var(--surface))]">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Signature</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => handleImageUpload(e.target.files?.[0], 'signatureUrl')}
                  />
                </label>
                {settings.signatureUrl && (
                  <button
                    type="button"
                    onClick={() => setSettings({ ...settings, signatureUrl: '' })}
                    className="block text-[11px] text-red-600 hover:underline"
                  >
                    Remove signature
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* GST & Bank Details */}
      <section className="rounded-2xl p-6 bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/50 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">GST & Tax Configuration</h2>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={settings.gst.enabled}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  gst: { ...settings.gst, enabled: e.target.checked },
                })
              }
              className="accent-[hsl(var(--primary))]"
            />
            <span>Enable GST Calculation</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <LineInput
            label="Owner GSTIN"
            value={settings.gst.gstin}
            onChange={(e) =>
              setSettings({
                ...settings,
                gst: { ...settings.gst, gstin: e.target.value.toUpperCase() },
              })
            }
            mono
          />
          <LineInput
            label="State Code"
            value={settings.gst.stateCode}
            onChange={(e) =>
              setSettings({
                ...settings,
                gst: { ...settings.gst, stateCode: e.target.value },
              })
            }
            mono
          />
          <LineInput
            label="Default GST Rate (%)"
            type="number"
            value={String(settings.gst.defaultRate)}
            onChange={(e) =>
              setSettings({
                ...settings,
                gst: { ...settings.gst, defaultRate: Number(e.target.value) || 0 },
              })
            }
            rightAlign
            mono
          />
        </div>

        <h3 className="text-sm font-semibold pt-3 border-t border-[hsl(var(--border))]">
          Bank & UPI Payment Details
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <LineInput
            label="Bank Name"
            value={settings.bank.bankName}
            onChange={(e) =>
              setSettings({ ...settings, bank: { ...settings.bank, bankName: e.target.value } })
            }
          />
          <LineInput
            label="Account Name"
            value={settings.bank.accountName}
            onChange={(e) =>
              setSettings({ ...settings, bank: { ...settings.bank, accountName: e.target.value } })
            }
          />
          <LineInput
            label="Account Number"
            value={settings.bank.accountNumber}
            onChange={(e) =>
              setSettings({
                ...settings,
                bank: { ...settings.bank, accountNumber: e.target.value },
              })
            }
            mono
          />
          <LineInput
            label="IFSC Code"
            value={settings.bank.ifsc}
            onChange={(e) =>
              setSettings({
                ...settings,
                bank: { ...settings.bank, ifsc: e.target.value.toUpperCase() },
              })
            }
            mono
          />
          <LineInput
            label="UPI ID (for QR code)"
            value={settings.bank.upi}
            onChange={(e) =>
              setSettings({ ...settings, bank: { ...settings.bank, upi: e.target.value } })
            }
            mono
          />
        </div>

        {/* Custom Payment QR Upload */}
        <div className="pt-3 border-t border-[hsl(var(--border))]">
          <p className="text-xs font-medium text-[hsl(var(--muted-foreground))] mb-2">
            Payment QR Code (PNG/JPG) — overrides auto-generated UPI QR when uploaded
          </p>
          <div className="flex items-center gap-4">
            {settings.paymentQrUrl ? (
              <img
                src={settings.paymentQrUrl}
                alt="Payment QR"
                referrerPolicy="no-referrer"
                className="w-20 h-20 object-contain border border-[hsl(var(--border))] rounded-xl p-1 bg-white"
              />
            ) : (
              <div className="w-20 h-20 border border-dashed border-[hsl(var(--border))] rounded-xl flex items-center justify-center text-[11px] text-center px-2 text-[hsl(var(--muted-foreground))]">
                Auto UPI QR
              </div>
            )}
            <div className="space-y-1">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[hsl(var(--border))] rounded cursor-pointer hover:bg-[hsl(var(--surface))]">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Payment QR</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => handleImageUpload(e.target.files?.[0], 'paymentQrUrl')}
                />
              </label>
              {settings.paymentQrUrl && (
                <button
                  type="button"
                  onClick={() => setSettings({ ...settings, paymentQrUrl: '' })}
                  className="block text-[11px] text-red-600 hover:underline"
                >
                  Remove uploaded QR
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Numbering & Quotation Defaults */}
      <section className="rounded-2xl p-6 bg-white dark:bg-[hsl(var(--surface))] border border-[hsl(var(--border))]/50 space-y-4">
        <h2 className="text-sm font-semibold">Numbering, Defaults & Email Template</h2>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <LineInput
            label="Prefix"
            value={settings.numbering.prefix}
            onChange={(e) =>
              setSettings({
                ...settings,
                numbering: { ...settings.numbering, prefix: e.target.value.toUpperCase() },
              })
            }
            mono
          />
          <LineInput
            label="Padding Digits"
            type="number"
            min="2"
            max="6"
            value={String(settings.numbering.padding)}
            onChange={(e) =>
              setSettings({
                ...settings,
                numbering: { ...settings.numbering, padding: Number(e.target.value) || 3 },
              })
            }
            mono
          />
          <LineInput
            label="Default Validity (days)"
            type="number"
            min="1"
            value={String(settings.defaultValidityDays)}
            onChange={(e) =>
              setSettings({
                ...settings,
                defaultValidityDays: Number(e.target.value) || 15,
              })
            }
            mono
          />
          <LineSelect
            label="Theme"
            value={settings.theme}
            onChange={(e) => {
              const nextTheme = e.target.value as 'light' | 'dark' | 'system';
              setSettings({
                ...settings,
                theme: nextTheme,
              });
              if (nextTheme === 'dark' || nextTheme === 'light') {
                onThemeChange(nextTheme);
              } else {
                const prefersDark =
                  typeof window !== 'undefined' &&
                  window.matchMedia('(prefers-color-scheme: dark)').matches;
                onThemeChange(prefersDark ? 'dark' : 'light');
              }
            }}
            options={[
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
              { value: 'system', label: 'System' },
            ]}
          />
        </div>

        <LineTextarea
          label="Default Terms & Conditions (one clause per line)"
          value={settings.defaultTerms.join('\n')}
          onChange={(e) =>
            setSettings({
              ...settings,
              defaultTerms: e.target.value.split('\n'),
            })
          }
          rows={6}
        />

        <div className="pt-3 border-t border-[hsl(var(--border))] space-y-4">
          <LineInput
            label="Default Email Subject"
            value={settings.emailDefaults.subject}
            onChange={(e) =>
              setSettings({
                ...settings,
                emailDefaults: { ...settings.emailDefaults, subject: e.target.value },
              })
            }
          />
          <LineTextarea
            label="Default Email Body"
            value={settings.emailDefaults.body}
            onChange={(e) =>
              setSettings({
                ...settings,
                emailDefaults: { ...settings.emailDefaults, body: e.target.value },
              })
            }
            rows={5}
            hint="Placeholders: {{clientName}}, {{quotationNumber}}, {{amount}}, {{validUntil}}, {{link}}"
          />
        </div>
      </section>
    </form>
  );
};
