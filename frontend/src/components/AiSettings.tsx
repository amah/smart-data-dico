import { useEffect, useState } from 'react';
import {
  AIToolCategory,
  AIPolicyDecision,
  loadPolicy,
  savePolicy,
  DEFAULT_AI_AUTO_APPROVE_POLICY,
} from '../plugins/ai-assistance/utils/aiAutoApprovePolicy';
import { aiConfigApi } from '../services/ownServer';
import McpServersSection from './McpServersSection';

// Model defaults are owned by the backend (`getDefaultModel` in
// aiController.ts) — anthropic/openai resolve a current default when
// the field is left blank, openai-compatible requires explicit input.
// Don't pin model strings here; they go stale and the UI rejects on save.
const PROVIDER_PRESETS: Record<string, { name: string; baseURL?: string; modelHint?: string }> = {
  'anthropic': { name: 'Anthropic' },
  'openai': { name: 'OpenAI' },
  'openai-compatible': { name: 'OpenAI-Compatible', baseURL: '', modelHint: 'required (e.g. openai/gpt-4o-mini)' },
};

const KNOWN_ENDPOINTS = [
  { label: 'Mammouth AI', baseURL: 'https://api.mammouth.ai/v1', provider: 'openai-compatible' },
  { label: 'OpenRouter', baseURL: 'https://openrouter.ai/api/v1', provider: 'openai-compatible' },
  { label: 'Custom', baseURL: '', provider: 'openai-compatible' },
];

/** Which provider answers in the AI chat. */
export function AiSettings() {
  // AI Config state
  const [aiProvider, setAiProvider] = useState('anthropic');
  const [aiModel, setAiModel] = useState('');
  const [aiApiKey, setAiApiKey] = useState('');
  const [aiBaseURL, setAiBaseURL] = useState('');
  const [aiName, setAiName] = useState('');
  const [aiSaving, setAiSaving] = useState(false);
  const [aiMessage, setAiMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [aiConfigPath, setAiConfigPath] = useState('');

  // Load AI config
  useEffect(() => {
    aiConfigApi.get().then((data) => {
      setAiProvider(data.provider || 'anthropic');
      setAiModel(data.model || '');
      setAiApiKey(''); // Don't pre-fill masked key
      setAiBaseURL(data.baseURL || '');
      setAiName(data.name || '');
      setAiConfigPath(data.configPath || '');
    }).catch(() => {});
  }, []);

  const handleAiSave = async () => {
    if (!aiApiKey && !aiApiKey.trim()) {
      setAiMessage({ type: 'error', text: 'API key is required' });
      return;
    }
    setAiSaving(true);
    setAiMessage(null);
    try {
      await aiConfigApi.save({
        provider: aiProvider,
        // Send model as-is. Backend applies its own default for
        // anthropic/openai when blank, and 400s on openai-compatible
        // without a model — we don't shadow that with a stale UI default.
        model: aiModel,
        apiKey: aiApiKey,
        baseURL: aiProvider === 'openai-compatible' ? aiBaseURL : undefined,
        name: aiName || undefined,
      });
      setAiMessage({ type: 'success', text: 'AI configuration saved' });
      setAiApiKey(''); // Clear after save
    } catch (err: any) {
      setAiMessage({ type: 'error', text: err.response?.data?.message || 'Failed to save' });
    } finally {
      setAiSaving(false);
    }
  };

  return (
    <>
      <div className="md:col-span-2">
        <h2 className="text-xl font-bold mb-4 mt-4">AI Assistant</h2>
        {aiConfigPath && (
          <p className="text-xs opacity-50 mb-3">Config file: <code>{aiConfigPath}</code></p>
        )}
      </div>

      <div className="form-control">
        <label className="label"><span className="label-text">Provider</span></label>
        <select
          className="select select-bordered w-full"
          value={aiProvider}
          onChange={(e) => {
            setAiProvider(e.target.value);
            // Clear model on provider switch; backend picks a
            // current default for anthropic/openai when blank.
            setAiModel('');
            if (e.target.value !== 'openai-compatible') setAiBaseURL('');
          }}
        >
          <option value="anthropic">Anthropic (Claude)</option>
          <option value="openai">OpenAI</option>
          <option value="openai-compatible">OpenAI-Compatible</option>
        </select>
      </div>

      <div className="form-control">
        <label className="label"><span className="label-text">Model</span></label>
        <input
          type="text"
          className="input input-bordered w-full"
          placeholder={PROVIDER_PRESETS[aiProvider]?.modelHint ?? '(uses backend default if blank)'}
          value={aiModel}
          onChange={(e) => setAiModel(e.target.value)}
        />
      </div>

      {aiProvider === 'openai-compatible' && (
        <>
          <div className="form-control">
            <label className="label"><span className="label-text">Endpoint</span></label>
            <select
              className="select select-bordered w-full"
              value={KNOWN_ENDPOINTS.find(e => e.baseURL === aiBaseURL)?.label || 'Custom'}
              onChange={(e) => {
                const ep = KNOWN_ENDPOINTS.find(k => k.label === e.target.value);
                if (ep) setAiBaseURL(ep.baseURL);
              }}
            >
              {KNOWN_ENDPOINTS.map(ep => (
                <option key={ep.label} value={ep.label}>{ep.label}</option>
              ))}
            </select>
          </div>

          <div className="form-control">
            <label className="label"><span className="label-text">Base URL</span></label>
            <input
              type="text"
              className="input input-bordered w-full"
              placeholder="https://api.example.com/v1"
              value={aiBaseURL}
              onChange={(e) => setAiBaseURL(e.target.value)}
            />
          </div>
        </>
      )}

      <div className="form-control md:col-span-2">
        <label className="label"><span className="label-text">API Key</span></label>
        <input
          type="password"
          className="input input-bordered w-full"
          placeholder="Enter API key (leave empty to keep existing)"
          value={aiApiKey}
          onChange={(e) => setAiApiKey(e.target.value)}
        />
      </div>

      <div className="md:col-span-2 flex items-center gap-3">
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={handleAiSave}
          disabled={aiSaving}
        >
          {aiSaving ? <><span className="loading loading-spinner loading-xs"></span> Saving...</> : 'Save AI Config'}
        </button>
        {aiMessage && (
          <span className={`text-sm ${aiMessage.type === 'success' ? 'text-success' : 'text-error'}`}>
            {aiMessage.text}
          </span>
        )}
      </div>
    </>
  );
}

/** What the AI chat may do without asking, and the servers it uses. */
export function AiPolicySettings() {
  // Per-category auto-approve policy (#59). Loaded from localStorage on
  // mount; saved synchronously on every radio change so the AIChatPanel
  // (in the same window or another tab via the storage event) picks it
  // up immediately.
  const [autoApprovePolicy, setAutoApprovePolicy] = useState(() => loadPolicy());

  const updatePolicyDecision = (category: AIToolCategory, decision: AIPolicyDecision) => {
    setAutoApprovePolicy(prev => {
      const next = { ...prev, [category]: decision };
      savePolicy(next);
      return next;
    });
  };

  const resetPolicyDefaults = () => {
    setAutoApprovePolicy(() => {
      const next = { ...DEFAULT_AI_AUTO_APPROVE_POLICY };
      savePolicy(next);
      return next;
    });
  };

  return (
    <>
      {/* AI Auto-approve policy (#59) */}
      <div className="md:col-span-2" id="ai-auto-approve">
        <h3 className="text-lg font-bold mb-2 mt-4">Auto-approve policy</h3>
        <p className="text-sm opacity-70 mb-3">
          Choose which tool categories run without confirmation. Reads and navigation are
          safe to auto-approve; writes default to review so you see what the assistant
          is about to change. Delete operations always require review.
        </p>
        <div className="overflow-x-auto" data-testid="ai-policy-table">
          <table className="table table-sm">
            <thead>
              <tr>
                <th>Category</th>
                <th>Tools</th>
                <th className="text-center">Auto</th>
                <th className="text-center">Review</th>
                <th className="text-center">Off</th>
              </tr>
            </thead>
            <tbody>
              {([
                { category: 'read' as AIToolCategory, label: 'Read', tools: 'listEntities, listStereotypes, getEntityDetails, listPackages', allowAuto: true },
                { category: 'navigate' as AIToolCategory, label: 'Navigate', tools: 'navigateTo', allowAuto: true },
                { category: 'create' as AIToolCategory, label: 'Create', tools: 'createEntity, createRelationship', allowAuto: true },
                { category: 'modify' as AIToolCategory, label: 'Modify', tools: 'updateEntity, updateRelationship (future)', allowAuto: true },
                { category: 'delete' as AIToolCategory, label: 'Delete', tools: 'deleteEntity (future)', allowAuto: false },
              ]).map(row => {
                const current = autoApprovePolicy[row.category];
                return (
                  <tr key={row.category} data-testid={`ai-policy-row-${row.category}`}>
                    <td className="font-medium">{row.label}</td>
                    <td className="text-xs opacity-70">{row.tools}</td>
                    <td className="text-center">
                      {row.allowAuto ? (
                        <input
                          type="radio"
                          className="radio radio-sm radio-success"
                          name={`policy-${row.category}`}
                          data-testid={`ai-policy-${row.category}-auto`}
                          checked={current === 'auto'}
                          onChange={() => updatePolicyDecision(row.category, 'auto')}
                        />
                      ) : (
                        <span className="text-xs opacity-30" title="Delete operations may not be auto-approved">n/a</span>
                      )}
                    </td>
                    <td className="text-center">
                      <input
                        type="radio"
                        className="radio radio-sm radio-warning"
                        name={`policy-${row.category}`}
                        data-testid={`ai-policy-${row.category}-review`}
                        checked={
                          // For the delete row, treat both 'review' and 'off' as
                          // selecting Review at runtime; we pick the visible
                          // bullet based on the stored value to preserve any
                          // hand-written 'off' state.
                          row.allowAuto ? current === 'review' : current === 'review'
                        }
                        onChange={() => updatePolicyDecision(row.category, 'review')}
                      />
                    </td>
                    <td className="text-center">
                      {row.allowAuto ? (
                        <span className="text-xs opacity-30" title="Use Review to disable auto-approve while still letting the assistant queue actions">—</span>
                      ) : (
                        <input
                          type="radio"
                          className="radio radio-sm"
                          name={`policy-${row.category}`}
                          data-testid={`ai-policy-${row.category}-off`}
                          checked={current === 'off'}
                          onChange={() => updatePolicyDecision(row.category, 'off')}
                          title="Same effect as Review for delete; reserved for a future hard block"
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-3">
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={resetPolicyDefaults}
          >
            Reset to defaults
          </button>
        </div>
      </div>

      {/* MCP servers — #178 slice 2 */}
      <div className="md:col-span-2">
        <McpServersSection />
      </div>
    </>
  );
}
