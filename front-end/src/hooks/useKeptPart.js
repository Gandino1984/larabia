// front-end/src/hooks/useKeptPart.js
//
// What a page wants back after a reload besides being the page that's open:
// its tab, its step… (utils/viewMemory.js). It starts from
// `partAtLoad(name)`; closing the page forgets it.
import { useEffect } from 'react';
import { forgetPart, keepPart } from '../utils/viewMemory';

export default function useKeptPart(name, value) {
  const text = JSON.stringify(value);
  useEffect(() => { keepPart(name, JSON.parse(text)); }, [name, text]);
  useEffect(() => () => forgetPart(name), [name]);
}
