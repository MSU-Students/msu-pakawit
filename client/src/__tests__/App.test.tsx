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

import App from '../App';
import { db } from '../modules/offline/db';

jest.mock('../modules/shared/apiClient', () => ({
  apiClient: { get: jest.fn(), post: jest.fn() },
}));

describe('MSU Pakawit App Shell (Sprint 0 Inception)', () => {
  afterEach(async () => {
    window.localStorage.clear();
    jest.restoreAllMocks();
    await db.profileImages.delete('local-demo-profile');
  });

  it('renders application title and navigation', () => {
    render(<App />);
    const titleElements = screen.getAllByText(/MSU PAKAWIT/i);
    expect(titleElements.length).toBeGreaterThan(0);
    expect(screen.getByText(/Sprint 0: Architecture, Setup & Design Standards/i)).toBeInTheDocument();
  });

  it('removes account details from the storefront dashboard', async () => {
    window.localStorage.setItem('accessToken', 'dashboard-test-token');
    let resolveProfile!: (response: ApiResponse<UserProfileData>) => void;
    const profileRequest = jest.spyOn(apiClient, 'get').mockReturnValue(
      new Promise<ApiResponse<UserProfileData>>((resolve) => {
        resolveProfile = resolve;
      }),
    );

    render(<App />);

    expect(screen.getByText("Amina's Campus Supplies & Snacks")).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Account overview' })).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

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

    expect(profileRequest).not.toHaveBeenCalled();
  });

  it('shows MSU ID and academic schedules on the profile page', () => {
    window.localStorage.setItem('accessToken', 'profile-test-token');
    jest.spyOn(apiClient, 'get').mockResolvedValue({
      success: true,
      data: {
        id: 'user-1',
        fullName: 'Amina Radiamoda',
        email: 'amina@msumain.edu.ph',
        role: 'STUDENT',
      },
    });

    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Profile' })[0]);

    expect(screen.getByText('MSU ID')).toBeInTheDocument();
    expect(screen.getByText('2023-01429')).toBeInTheDocument();
    expect(screen.getByText('Academic Schedules')).toBeInTheDocument();
    expect(screen.getByText('CS121: Data Structures and Algorithms')).toBeInTheDocument();
    expect(screen.getByText(/Monday \| Room: CS Lab 2/)).toBeInTheDocument();
  });
});
