import { useTranslation } from 'react-i18next';
import { ONBOARDING_STEP_IDS, type OnboardingStepId } from '../constants';
import { ShieldCheckIcon, StepCheckIcon } from './icons';

type SetupSidebarProps = {
  currentStep: OnboardingStepId;
  /**
   * §6: Optional step list. When the API key is already configured,
   * onboarding collapses to two steps (language → workspace),
   * skipping the connection step.
   */
  steps?: readonly OnboardingStepId[];
};

export default function SetupSidebar({ currentStep, steps = ONBOARDING_STEP_IDS }: SetupSidebarProps) {
  const { t } = useTranslation('onboarding');
  const stepIds = steps;
  const currentIndex = stepIds.indexOf(currentStep);

  return (
    <aside className="setup-sidebar">
      <div>
        <div className="setup-icon" aria-hidden="true">
          <img alt="" src={`/eastyundesk-icon-128.png?v=${import.meta.env.VITE_EASTYUNDESK_ICONS}`} />
        </div>
        <p className="sidebar-kicker">{t('sidebar.kicker')}</p>
        <h2>{t('sidebar.title')}</h2>
        <ol className="progress-rail" aria-label={t('common:uiText.setupProgress')}>
          {stepIds.map((stepId, index) => {
            const status = index < currentIndex ? 'done' : index === currentIndex ? 'active' : '';
            return (
              <li
                key={stepId}
                className={status}
                aria-current={index === currentIndex ? 'step' : undefined}
              >
                <span className="step-marker" aria-hidden="true">
                  {status === 'done' ? <StepCheckIcon /> : index + 1}
                </span>
                <span>{t(`steps.${stepId}`)}</span>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="privacy-note">
        <ShieldCheckIcon />
        <strong>{t('sidebar.privacyTitle')}</strong>
      </div>
    </aside>
  );
}
