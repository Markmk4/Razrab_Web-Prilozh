import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import WarehouseFilters from './WarehouseFilters';

const DEFAULT_FILTERS = {
  warehouseClass: 'ALL',
  maxPrice: '',
  minArea: '',
  heating: false,
  ramp: false,
  security: false,
};

describe('WarehouseFilters', () => {
  it('TC-CAT-02 / TC-CAT-03: отображает счётчик, передаёт изменения фильтров и сбрасывает их', async () => {
    const user = userEvent.setup();
    const onSearchChange = vi.fn();
    const onFilterChange = vi.fn();
    const onResetFilters = vi.fn();

    render(
      <WarehouseFilters
        searchQuery=""
        onSearchChange={onSearchChange}
        filters={DEFAULT_FILTERS}
        onFilterChange={onFilterChange}
        onResetFilters={onResetFilters}
        totalFound={4}
      />
    );

    expect(screen.getByText('Найдено: 4')).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText(/Южный/i), 'А');
    expect(onSearchChange).toHaveBeenCalledWith('А');

    await user.selectOptions(screen.getByLabelText(/класс склада/i), 'A');
    expect(onFilterChange).toHaveBeenCalledWith({ ...DEFAULT_FILTERS, warehouseClass: 'A' });

    await user.click(screen.getByLabelText(/отапливаемый/i));
    expect(onFilterChange).toHaveBeenCalledWith({ ...DEFAULT_FILTERS, heating: true });

    await user.click(screen.getByRole('button', { name: /сбросить фильтры/i }));
    expect(onResetFilters).toHaveBeenCalledTimes(1);
  });
});