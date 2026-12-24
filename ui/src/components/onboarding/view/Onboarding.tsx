import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authenticatedFetch } from '../../../utils/api';
import { CONFIGURED_ONBOARDING_STEP_IDS, ONBOARDING_STEP_IDS, type OnboardingStepId } from './constants';
import useLlmSetup from './hooks/useLlmSetup';
import useOnboardingWorkspace from './hooks/useOnboardingWorkspace';
import ConnectionStep from './subcomponents/ConnectionStep';
import LanguageStep from './subcomponents/LanguageStep';
import SetupSidebar from './subcomponents/SetupSidebar';
import WorkspaceStep from './subcomponents/WorkspaceStep';
import './Onboarding.css';

type OnboardingProps = {
  onComplete?: () => void | Promise<void>;
};

export default function Onboarding({ onComplete }: OnboardingProps) {
  const navigate = useNavigate();
  const [currentStep, setCurrentStep] = useState<OnboardingStepId>('language');
  const [completeError, setCompleteError] = useState('');
  const [isFinishing, setIsFinishing] = useState(false);
  const finishingRef = useRef(false);
  const llm = useLlmSetup();
  const workspace = useOnboardingWorkspace();

  // §6: When the built-in provider already has an API key configured (existing
  // installation that was upgraded, or the user re-entered onboarding), collapse
  // to a 2-step flow: language → workspace, skipping the connection step.
  // Use hasPreconfiguredKey (set once from existing config) rather than the live
  // hasUsableApiKey so typing a key during the wizard does not jump to workspace.
  const activeStepIds: readonly OnboardingStepId[] = llm.hasPreconfiguredKey ? CONFIGURED_ONBOARDING_STEP_IDS : ONBOARDING_STEP_IDS;

  useEffect(() => {
    // If the user lands on `connection` but the key is already configured, skip
    // forward to the workspace step so they don't re-test a working connection.
    if (currentStep === 'connection' && llm.hasPreconfiguredKey) {
      setCurrentStep('workspace');
    }
  }, [currentStep, llm.hasPreconfiguredKey]);

  const goTo = useCallback((step: OnboardingStepId) => {
    setCompleteError('');
    setCurrentStep(step);
  }, []);

  const goBack = useCallback(() => {
    const index = activeStepIds.indexOf(currentStep);
    if (index > 0) {
      goTo(activeStepIds[index - 1] as OnboardingStepId);
    }
  }, [activeStepIds, currentStep, goTo]);

  const goNext = useCallback(() => {
    const index = activeStepIds.indexOf(currentStep);
    if (index < activeStepIds.length - 1) {
      goTo(activeStepIds[index + 1] as OnboardingStepId);
    }
  }, [activeStepIds, currentStep, goTo]);

  const handleConnectionContinue = useCallback(async () => {
    try {
      await llm.handleSave();
      goNext();
    } catch {
      /* error is surfaced by the connection form */
    }
  }, [goNext, llm]);

  const handleFinish = useCallback(async () => {
    if (finishingRef.current) return;
    finishingRef.current = true;
    setIsFinishing(true);
    setCompleteError('');
    try {
      const project = await workspace.createWorkspace();
      const response = await authenticatedFetch('/api/user/complete-onboarding', { method: 'POST' });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to complete onboarding');
      }
      // Refreshing the auth gate can unmount onboarding immediately. Set the
      // destination first so the shell resolves this workspace on its first render.
      if (typeof project?.name === 'string' && project.name) {
        navigate(`/p/${encodeURIComponent(project.name)}`, { replace: true });
      }
      await onComplete?.();
    } catch (caughtError) {
      setCompleteError(caughtError instanceof Error ? caughtError.message : 'Failed to complete onboarding');
    } finally {
      finishingRef.current = false;
      setIsFinishing(false);
    }
  }, [navigate, onComplete, workspace]);

  const handleSkipChat = useCallback(async () => {
    setCompleteError('');
    try {
      const response = await authenticatedFetch('/api/user/complete-onboarding', { method: 'POST' });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to complete onboarding');
      }
      await onComplete?.();
    } catch (caughtError) {
      setCompleteError(caughtError instanceof Error ? caughtError.message : 'Failed to complete onboarding');
    }
  }, [onComplete]);

  return (
    <main className="onboarding-shell prototype-shell desktop-prototype-shell" data-platform="desktop">
      <section className="onboarding-frame" aria-live="polite">
        <SetupSidebar currentStep={currentStep} steps={activeStepIds} />
        <div className="setup-content">
          {currentStep === 'language' && (
            <LanguageStep onContinue={goNext} />
          )}
          {currentStep === 'connection' && (
            <ConnectionStep llm={llm} onBack={goBack} onContinue={handleConnectionContinue} requirePassedTest />
          )}
          {currentStep === 'workspace' && (
            <WorkspaceStep
              draft={workspace.draft}
              error={completeError || workspace.error}
              progress={workspace.progress}
              isCreating={isFinishing || workspace.isCreating}
              onWorkspacePathChange={workspace.setWorkspacePath}
              onBack={goBack}
              onSkipChat={handleSkipChat}
              onFinish={handleFinish}
            />
          )}
        </div>
      </section>
    </main>
  );
}
