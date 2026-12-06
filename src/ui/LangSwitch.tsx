import { getLang, setLang } from '../i18n';

/** English / हिंदी switch. Never translated itself, so each language shows in its own script. */
export function LangSwitch() {
  const cur = getLang();
  return (
    <div className="lang-switch" translate="no" role="group" aria-label="Language / भाषा">
      <button type="button" className={cur === 'en' ? 'on' : ''} aria-pressed={cur === 'en'} onClick={() => cur !== 'en' && setLang('en')}>
        English
      </button>
      <button type="button" className={cur === 'hi' ? 'on' : ''} aria-pressed={cur === 'hi'} onClick={() => cur !== 'hi' && setLang('hi')} lang="hi">
        हिंदी
      </button>
    </div>
  );
}
