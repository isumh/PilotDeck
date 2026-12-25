import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWorkspaceFolderPicker } from '../../../project-creation-wizard/hooks/useWorkspaceFolderPicker';
import FolderBrowserModal from '../../../project-creation-wizard/components/FolderBrowserModal';
import type { WorkspaceDraft } from '../types';
import { ArrowLeftIcon, FolderBrowseIcon, StepCheckIcon } from './icons';

type WorkspaceStepBaseProps = {
  draft: WorkspaceDraft;
  error: string;
  progress: string;
  isCreating: boolean;
  onWorkspacePathChange: (workspacePath: string) => void;
  onFinish: () => void | Promise<void>;
};

export type WorkspaceStepProps = WorkspaceStepBaseProps & (
  | {
      variant?: 'onboarding';
      onBack: () => void;
      onSkipChat: () => void | Promise<void>;
      onCancel?: never;
    }
  | {
      variant: 'dialog';
      onCancel: () => void;
      onBack?: never;
      onSkipChat?: never;
    }
);

export default function WorkspaceStep(props: WorkspaceStepProps) {
  const {
    draft,
    error,
    progress,
    isCreating,
    onWorkspacePathChange,
    onFinish,
  } = props;
  const isDialog = props.variant === 'dialog';
  const { t } = useTranslation('onboarding');
  const { t: tCommon } = useTranslation();
  const [pathInvalid, setPathInvalid] = useState(false);

  const handlePathChange = (value: string) => {
    setPathInvalid(false);
    onWorkspacePathChange(value);
  };

  const picker = useWorkspaceFolderPicker(draft.workspacePath, handlePathChange);

  const disabled = isCreating || picker.picking;
  const handleCreateWorkspace = () => {
    if (!draft.workspacePath.trim()) {
      setPathInvalid(true);
      return;
    }
    void onFinish();
  };

  return (
    <div className="content-page workspace-setup-page">
      <header className="page-intro">
        <h1 id={isDialog ? 'create-workspace-dialog-title' : undefined}>{t('workspace.title')}</h1>
        <p className="intro-copy">
          {isDialog ? t('workspace.dialogIntro') : t('workspace.intro')}
        </p>
      </header>

      <form className="workspace-simple-form" onSubmit={(event) => event.preventDefault()}>
        <label className={`workspace-form-row${pathInvalid ? ' invalid' : ''}`}>
          <span>{t('workspace.pathLabel')}</span>
          <span className="workspace-field-stack workspace-path-field-stack">
            <span className="workspace-path-control">
              <input
                type="text"
                value={draft.workspacePath}
                onChange={(event) => handlePathChange(event.target.value)}
                aria-invalid={pathInvalid}
                aria-required="true"
                disabled={disabled}
              />
              <button
                type="button"
                className="folder-browse-button"
                aria-label={t('workspace.browse')}
                title={t('workspace.browse')}
                onClick={() => void picker.open()}
                disabled={disabled}
              >
                <FolderBrowseIcon width={20} height={20} />
              </button>
            </span>
            <small className="workspace-name-help">
              {pathInvalid ? t('workspace.pathRequired') : t('workspace.pathHint')}
            </small>
          </span>
        </label>
      </form>

      {(error || progress) && (
        <div className={error ? 'workspace-error' : 'field-help'}>
          {error || progress}
        </div>
      )}

      <div className="footer-actions workspace-create-actions">
        {isDialog ? (
          <button
            className="button secondary"
            type="button"
            onClick={props.onCancel}
            disabled={disabled}
          >
            {tCommon('buttons.cancel')}
          </button>
        ) : (
          <button
            className="button secondary"
            type="button"
            onClick={props.onBack}
            disabled={disabled}
          >
            <ArrowLeftIcon width={18} height={18} />
            {t('actions.back')}
          </button>
        )}
        <div className="workspace-primary-actions">
          {isDialog ? null : (
            <button
              className="button secondary direct-chat-button"
              type="button"
              onClick={() => {
                void props.onSkipChat();
              }}
              disabled={disabled}
            >
              {t('workspace.startChatting')}
            </button>
          )}
          <button
            className="button primary"
            type="button"
            onClick={handleCreateWorkspace}
            disabled={disabled}
          >
            <StepCheckIcon width={18} height={18} />
            {t('workspace.createWorkspace')}
          </button>
        </div>
      </div>

      <FolderBrowserModal {...picker.browserProps} />
    </div>
  );
}
