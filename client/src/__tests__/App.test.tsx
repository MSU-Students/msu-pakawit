import { apiClient } from '../modules/shared/apiClient';
import type { ApiResponse } from '../modules/shared/types';
import type { UserProfileData } from '../modules/users/UserProfile';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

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

  it('only shows User Management after verifying an admin role', async () => {
    window.localStorage.setItem('accessToken', 'admin-test-token');
    jest.spyOn(apiClient, 'get').mockResolvedValue({
      success: true,
      data: {
        id: 'admin-user',
        fullName: 'Admin User',
        email: 'admin@example.test',
        role: 'ADMIN',
      },
    });

    render(<App />);

    const userManagementButtons = await screen.findAllByRole('button', { name: 'User Management' });
    expect(userManagementButtons).toHaveLength(2);
    fireEvent.click(userManagementButtons[0]);
    expect(screen.getByRole('heading', { name: 'User Management' })).toBeInTheDocument();
  });

  it('hides User Management from non-admin users', async () => {
    window.localStorage.setItem('accessToken', 'student-test-token');
    const profileRequest = jest.spyOn(apiClient, 'get').mockResolvedValue({
      success: true,
      data: {
        id: 'student-user',
        fullName: 'Student User',
        email: 'student@example.test',
        role: 'STUDENT',
      },
    });

    render(<App />);

    await waitFor(() => expect(profileRequest).toHaveBeenCalledWith('/users/me'));
    expect(screen.queryByRole('button', { name: 'User Management' })).not.toBeInTheDocument();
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
    expect(screen.getByText('Loading profile…')).toBeInTheDocument();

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
});
