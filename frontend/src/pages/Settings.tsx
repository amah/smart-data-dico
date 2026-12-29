import { useMay } from '../hooks/useCanEdit';
import { hostTheme, type Theme } from '../look';
import { Fragment, useState } from 'react';
import { usePrefs } from '../hooks/usePrefs';
import { useEdited } from '../hooks/useEdited';
import { model } from '../model/access';
import { useAnswer } from '../model/hooks';
import { errorText } from '../utils/errorText';
import { getSettingsSections } from '../plugins/settingsContributions';
import { MetadataEntry } from '../types';
import { useKeyboardShortcutsEnabled } from '../hooks/useKeyboardShortcuts';
import MetadataEditor from '../components/MetadataEditor';

const NOTHING_SAID: { stereotype?: string; metadata: MetadataEntry[] } = { metadata: [] };

const Settings = () => {
  const { enabled: shortcutsEnabled, toggle: toggleShortcuts } = useKeyboardShortcutsEnabled();

  // Model-level metadata state (#94)
  const { answer: stored } = useAnswer('settings.metadata', []);
  const { value: about, from, edit, saved } = useEdited(stored ?? NOTHING_SAID);
  const modelMetadata = about.metadata || [];
  const modelStereotypeId = about.stereotype || '';
  const { answer: modelStereotypes = [] } = useAnswer('stereotypes.all', ['model']);
  const [modelSaving, setModelSaving] = useState(false);
  const [modelMessage, setModelMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleModelSave = async () => {
    setModelSaving(true);
    setModelMessage(null);
    try {
      await model().save('settings.saveMetadata', [{
        stereotype: modelStereotypeId || undefined,
        metadata: modelMetadata,
      }], from);
      saved(about);
      setModelMessage({ type: 'success', text: 'Model metadata saved' });
    } catch (err) {
      setModelMessage({ type: 'error', text: errorText(err, 'Failed to save') });
    } finally {
      setModelSaving(false);
    }
  };

  const selectedModelStereotype = modelStereotypes.find(s => s.id === modelStereotypeId) || null;

  const canSave = useMay('settings.saveMetadata');
  const { theme, setTheme } = usePrefs();
  const isThemeOfHost = hostTheme() !== undefined;

  return (
    <div className="container mx-auto px-4 py-8">
      <h1 className="text-3xl font-bold mb-8">Settings</h1>
      
      <div className="card bg-base-100 shadow-xl">
        <div className="card-body">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {!isThemeOfHost && (
                <div className="form-control md:col-span-2 max-w-md">
                  <h2 className="text-xl font-bold mb-4">Appearance</h2>
                  <label className="label" htmlFor="settings-theme"><span className="label-text">Theme</span></label>
                  <select id="settings-theme" className="select select-bordered w-full" value={theme} onChange={(e) => setTheme(e.target.value as Theme)}>
                    <option value="light">Light</option>
                    <option value="dark">Dark</option>
                  </select>
                </div>
              )}

              {/* Model Settings (#94) */}
              <div className="md:col-span-2">
                <h2 className="text-xl font-bold mb-4 mt-4">Model Settings</h2>
                <p className="text-sm opacity-70 mb-3">
                  Metadata for the data dictionary as a whole — e.g. data-classification, compliance framework, owner.
                </p>

                {canSave ? <>
                  <div className="form-control max-w-md mb-4">
                    <label className="label"><span className="label-text">Model Stereotype</span></label>
                    <select
                      className="select select-bordered select-sm"
                      value={modelStereotypeId}
                      onChange={(e) => { const stereotype = e.target.value; edit((before) => ({ ...before, stereotype })); }}
                    >
                      <option value="">— None —</option>
                      {modelStereotypes.map(s => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>

                  <MetadataEditor
                    entries={modelMetadata}
                    stereotypes={selectedModelStereotype ? [selectedModelStereotype] : []}
                    onChange={(metadata) => edit((before) => ({ ...before, metadata }))}
                  />

                  <div className="flex items-center gap-3 mt-4">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={handleModelSave}
                      disabled={modelSaving}
                    >
                      {modelSaving ? <><span className="loading loading-spinner loading-xs"></span> Saving...</> : 'Save Model Metadata'}
                    </button>
                    {modelMessage && (
                      <span className={`text-sm ${modelMessage.type === 'success' ? 'text-success' : 'text-error'}`}>
                        {modelMessage.text}
                      </span>
                    )}
                  </div>
                </> : (
                  <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
                    {selectedModelStereotype && <><dt className="opacity-70">Stereotype</dt><dd>{selectedModelStereotype.name}</dd></>}
                    {modelMetadata.map(({ name, value }) => (
                      <Fragment key={name}><dt className="opacity-70">{name}</dt><dd>{typeof value === 'object' ? JSON.stringify(value) : String(value)}</dd></Fragment>
                    ))}
                  </dl>
                )}
              </div>

              {getSettingsSections().filter(({ needs }) => model().offers(needs)).map(({ Section, order }) => <Section key={order} />)}

              {/* Keyboard Shortcuts */}
              <div className="md:col-span-2">
                <h2 className="text-xl font-bold mb-4 mt-4">Keyboard Shortcuts</h2>
              </div>

              <div className="form-control md:col-span-2">
                <label className="label cursor-pointer justify-start gap-4">
                  <input
                    type="checkbox"
                    className="toggle toggle-primary"
                    checked={shortcutsEnabled}
                    onChange={(e) => toggleShortcuts(e.target.checked)}
                  />
                  <div>
                    <span className="label-text font-medium">Enable Keyboard Shortcuts</span>
                    <p className="text-xs opacity-70 mt-1">
                      Use keyboard shortcuts for navigation and actions. Press <kbd className="kbd kbd-xs">?</kbd> to see all shortcuts.
                    </p>
                  </div>
                </label>
              </div>
            </div>
        </div>
      </div>
    </div>
  );
};

export default Settings;