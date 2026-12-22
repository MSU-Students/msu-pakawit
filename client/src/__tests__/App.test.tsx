import { apiClient } from '../modules/shared/apiClient';
import type { ApiResponse } from '../modules/shared/types';
import type { UserProfileData } from '../modules/users/UserProfile';
import { act, fireEvent, render, screen } from '@testing-library/react';

jest.mock('../modules/shared/apiClient', () => ({
  apiClient: {
    hasAccessToken: false,
    setAccessToken: jest.fn(),
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
  },
}));

jest.mock('../modules/storefront/StoreCatalog', () => ({
  StoreCatalog: ({ store }: { store: { name: string } }) => {
    const React = require('react');
    return React.createElement(
      React.Fragment,
      null,
      React.createElement('span', null, store.name),
    );
  },
}));

import App from '../App';
import { db } from '../modules/offline/db';

describe('MSU Pakawit App Shell (Sprint 0 Inception)', () => {
  beforeEach(() => {
    window.localStorage.setItem('accessToken', 'app-test-token');
    jest.mocked(apiClient.get).mockResolvedValue({
      success: true,
      data: {
        id: 'test-user',
        fullName: 'Test User',
        email: 'test@example.com',
        role: 'STUDENT',
      },
    });
  });

  afterEach(async () => {
    window.localStorage.clear();
    jest.restoreAllMocks();
    jest.clearAllMocks();
    await db.profileImages.delete('local-demo-profile');
  });

  it('renders application title and navigation', () => {
    render(<App />);
    const titleElements = screen.getAllByText(/MSU PAKAWIT/i);
    expect(titleElements.length).toBeGreaterThan(0);
    expect(screen.getByText(/Sprint 0: Architecture, Setup & Design Standards/i)).toBeInTheDocument();
  });

  it('shows the account profile on the dashboard without blocking dashboard content', async () => {
    window.localStorage.setItem('accessToken', 'dashboard-test-token');
    let resolveProfile!: (response: ApiResponse<UserProfileData>) => void;
    const profileRequest = jest.spyOn(apiClient, 'get').mockReturnValue(
      new Promise<ApiResponse<UserProfileData>>((resolve) => {
        resolveProfile = resolve;
      }),
    );

    render(<App />);

    expect(screen.getByText("Amina's Campus Supplies & Snacks")).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Account overview' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading profile');

    await act(async () => {
      resolveProfile({
        success: true,
        data: {
          id: 'user-1',
          fullName: 'Amina Radiamoda',
          email: 'amina@msumain.edu.ph',
          role: 'STUDENT',
          phone: '+63 912 345 6789',
          alternativeEmail: 'amina.personal@example.com',
        },
      });
    });

    expect(screen.getByText('Amina Radiamoda')).toBeInTheDocument();
    expect(screen.getByText('amina@msumain.edu.ph')).toBeInTheDocument();
    expect(screen.getByText('Student')).toBeInTheDocument();
    expect(screen.getByText('+63 912 345 6789')).toBeInTheDocument();
    expect(screen.getByText('amina.personal@example.com')).toBeInTheDocument();
    expect(profileRequest).toHaveBeenCalledWith('/users/me', 'dashboard-test-token');
  });

  it('validates collected COD and claims the errand with the amount', async () => {
    let resolveClaim!: (response: ApiResponse) => void;
    const claimRequest = jest.spyOn(apiClient, 'patch').mockReturnValue(
      new Promise<ApiResponse>((resolve) => {
        resolveClaim = resolve;
      }),
    );

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Dispatch' }));

    const amountInput = screen.getByLabelText('Collected COD amount');
    fireEvent.click(screen.getByRole('button', { name: 'Accept Errand' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Collected COD amount is required.');

    fireEvent.change(amountInput, { target: { value: '-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Accept Errand' }));
    expect(screen.getByRole('alert')).toHaveTextContent('non-negative amount');

    fireEvent.change(amountInput, { target: { value: '12.345' } });
    fireEvent.click(screen.getByRole('button', { name: 'Accept Errand' }));
    expect(screen.getByRole('alert')).toHaveTextContent('two decimal places');
    expect(claimRequest).not.toHaveBeenCalled();

    fireEvent.change(amountInput, { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Accept Errand' }));

    expect(apiClient.setAccessToken).toHaveBeenCalledWith('app-test-token');
    expect(claimRequest).toHaveBeenCalledWith('/errands/ERR-1001/claim', { collectedCodAmount: 0 });
    expect(screen.getByRole('button', { name: /Claiming/ })).toBeDisabled();

    await act(async () => {
      resolveClaim({ success: true, message: 'Claim recorded.' });
    });

    expect(await screen.findByRole('status')).toHaveTextContent('Claim recorded.');
    expect(screen.getByRole('button', { name: 'Mark Purchased' })).toBeInTheDocument();
  });

  it('keeps the errand pending and shows the API error when claiming fails', async () => {
    const claimRequest = jest.spyOn(apiClient, 'patch').mockResolvedValue({ success: false, error: 'Claim rejected.' });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Dispatch' }));
    fireEvent.change(screen.getByLabelText('Collected COD amount'), { target: { value: '25.50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Accept Errand' }));

    expect(claimRequest).toHaveBeenCalledWith('/errands/ERR-1001/claim', { collectedCodAmount: 25.5 });
    expect(await screen.findByRole('alert')).toHaveTextContent('Claim rejected.');
    expect(screen.getByRole('button', { name: 'Accept Errand' })).toBeInTheDocument();
  });
});
