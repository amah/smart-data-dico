import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { AttributeType, type Attribute } from '../../types';
import AttributeEditor from '../AttributeEditor';

it('keeps the stereotypes of the attribute, which the form does not show', async () => {
  const stored = { uuid: 'a-1', name: 'email', description: 'Mail', type: AttributeType.STRING, required: true, stereotype: 'pii', additionalStereotypes: ['indexed'], multiplicity: '1..2' } as Attribute;
  const onSave = vi.fn().mockResolvedValue(undefined);
  render(<MemoryRouter><AttributeEditor isEdit initialData={stored} onSave={onSave} serviceProp="s" entityProp="E" /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Save Attribute' }));
  await waitFor(() => expect(onSave).toHaveBeenCalled());
  expect(onSave.mock.calls[0][0]).toMatchObject(stored);
});
