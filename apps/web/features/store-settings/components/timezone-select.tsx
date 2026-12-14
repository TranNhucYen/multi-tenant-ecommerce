'use client';

import { Select } from '@mantine/core';
import { useMemo } from 'react';
import { storeSettingsLabels as copy } from '../labels';

const suggested = new Map(Object.entries(copy.timezoneOptions));

function normalizeSearch(value: string) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[\s_]+/g, ' ')
    .trim();
}

export function TimezoneSelect({ defaultValue }: { defaultValue: string }) {
  const defaults = new Set([...suggested.keys(), defaultValue]);
  const options = useMemo(() => {
    const supported =
      typeof Intl.supportedValuesOf === 'function'
        ? Intl.supportedValuesOf('timeZone')
        : [];
    const zones = new Set([
      ...suggested.keys(),
      defaultValue,
      ...supported.map((zone) =>
        zone === 'Asia/Saigon' ? 'Asia/Ho_Chi_Minh' : zone,
      ),
    ]);
    return [...zones].map((value) => ({
      value,
      label: suggested.get(value) ?? value,
    }));
  }, [defaultValue]);

  return (
    <Select
      name="timezone"
      label={copy.timezone}
      defaultValue={defaultValue}
      placeholder={copy.timezoneSearch}
      data={options}
      searchable
      allowDeselect={false}
      onFocus={(event) => event.currentTarget.select()}
      nothingFoundMessage={copy.timezoneEmpty}
      filter={({ options, search }) => {
        const term = normalizeSearch(search);
        if (!term) return options.slice(0, defaults.size);
        return options
          .filter(
            (option) =>
              'value' in option &&
              (normalizeSearch(option.label).includes(term) ||
                (option.value === 'Asia/Ho_Chi_Minh' &&
                  normalizeSearch('Asia/Saigon Sai Gon').includes(term))),
          )
          .slice(0, 30);
      }}
    />
  );
}
