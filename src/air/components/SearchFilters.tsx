import { emptyFilters, Filters } from 'Air/ux/catalog';
import { ThemedButton } from 'Component/ThemedButton';
import { ThemedDropdown } from 'Component/ThemedDropdown';
import { ThemedScrollView } from 'Component/ThemedScrollView';
import { ThemedText } from 'Component/ThemedText';
import { t } from 'i18n/translate';
import { useState } from 'react';
import { FILM_COUNTRY_OPTIONS } from 'Screen/SettingsScreen/SettingsScreen.config';

const years = Array.from({ length: new Date().getFullYear() - 1886 }, (_, index) => {
  const value = String(new Date().getFullYear() + 2 - index);

  return { label: value, value };
});

export function SearchFilters({ value, apply }: { value: Filters; apply: (next: Filters) => void }) {
  const [draft, setDraft] = useState(value);
  const invalid = !!draft.to && Number(draft.from) > Number(draft.to);

  return (
    <ThemedScrollView>
      { (['from', 'to'] as const).map((key) => (
        <ThemedDropdown
          key={ key }
          header={ key === 'from' ? t('From year') : t('To year') }
          inputLabel={ `${key === 'from' ? t('From year') : t('To year') } ${ draft[key] || '—'}` }
          data={ [{ label: '—', value: '' }, ...years] }
          value={ draft[key] }
          onChange={ (item) => setDraft({ ...draft, [key]: item.value }) }
          closeOnChange
        />
      )) }
      { (['include', 'exclude'] as const).map((key) => (
        <ThemedDropdown
          key={ key }
          header={ key === 'include' ? t('Include countries') : t('Exclude countries') }
          inputLabel={ key === 'include' ? t('Include countries') : t('Exclude countries') }
          data={ FILM_COUNTRY_OPTIONS.map(({ value: name }) => ({
            value: name, label: (draft[key].includes(name) ? '✓ ' : '') + name,
          })) }
          onChange={ ({ value: name }) => {
            const other = key === 'include' ? 'exclude' : 'include';
            setDraft({
              ...draft,
              [key]: draft[key].includes(name) ? draft[key].filter((c) => c !== name) : [...draft[key], name],
              [other]: draft[other].filter((c) => c !== name),
            });
          } }
        />
      )) }
      <ThemedText>
        { draft.include.join(', ') }
        { ' ' }
        { draft.exclude.map((name) => `−${ name}`).join(', ') }
      </ThemedText>
      { invalid && <ThemedText>{ t('Invalid year range') }</ThemedText> }
      <ThemedButton title={ t('Apply filters') } onPress={ () => { if (!invalid) { apply(draft); } } } />
      <ThemedButton title={ t('Reset filters') } onPress={ () => { setDraft(emptyFilters); apply(emptyFilters); } } />
    </ThemedScrollView>
  );
}
