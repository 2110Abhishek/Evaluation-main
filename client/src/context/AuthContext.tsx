import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, getToken, setToken } from '~/lib/api';
import type { User } from '~/types';
import { generateAndStoreKeyPair, hasKeyMismatch, loadStoredKeyPair } from '~/utils/e2e';

interface AuthValue {
	user: User | null;
	loading: boolean;
	token: string | null;
	e2eKeyLost: boolean;
	resetE2EKeys: () => Promise<void>;
	updateUser: (user: User) => void;
	login: (email: string, password: string) => Promise<void>;
	register: (name: string, email: string, password: string) => Promise<void>;
	logout: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
	const queryClient = useQueryClient();
	const [token, setTokenState] = useState<string | null>(getToken());
	const [user, setUser] = useState<User | null>(null);
	const [loading, setLoading] = useState<boolean>(!!getToken());
	const [e2eKeyLost, setE2eKeyLost] = useState(false);

	const syncE2E = useCallback(async (u: User) => {
		const local = loadStoredKeyPair(u._id);
		if (!u.publicKey && !local) {
			try {
				const pub = await generateAndStoreKeyPair(u._id);
				if (pub) {
					const { data } = await api.patch('/users/me', { publicKey: pub });
					setUser(data.user);
					setE2eKeyLost(false);
					return;
				}
			} catch {
				/* Web Crypto unavailable or offline */
			}
		} else if (!u.publicKey && local) {
			try {
				const { data } = await api.patch('/users/me', { publicKey: JSON.stringify(local.publicJwk) });
				setUser(data.user);
			} catch {
				/* ignore */
			}
		}
		setE2eKeyLost(hasKeyMismatch(u._id, u.publicKey));
	}, []);

	const resetE2EKeys = useCallback(async () => {
		if (!user) return;
		const pub = await generateAndStoreKeyPair(user._id);
		if (!pub) return;
		const { data } = await api.patch('/users/me', { publicKey: pub });
		setUser(data.user);
		setE2eKeyLost(false);
	}, [user]);

	const start = useCallback(
		(nextToken: string, nextUser: User) => {
			setToken(nextToken);
			setTokenState(nextToken);
			setUser(nextUser);
			void syncE2E(nextUser);
		},
		[syncE2E]
	);

	const logout = useCallback(() => {
		setToken(null);
		setTokenState(null);
		setUser(null);
		setE2eKeyLost(false);
		queryClient.clear();
	}, [queryClient]);

	useEffect(() => {
		if (!getToken()) return;
		api
			.get('/auth/me')
			.then(({ data }) => {
				setUser(data.user);
				void syncE2E(data.user);
			})
			.catch(() => logout())
			.finally(() => setLoading(false));
	}, [logout, syncE2E]);

	const value = useMemo<AuthValue>(
		() => ({
			user,
			token,
			loading,
			e2eKeyLost,
			resetE2EKeys,
			updateUser: (nextUser: User) => setUser(nextUser),
			logout,
			login: async (email, password) => {
				const { data } = await api.post('/auth/login', { email, password });
				start(data.token, data.user);
			},
			register: async (name, email, password) => {
				const { data } = await api.post('/auth/register', { name, email, password });
				start(data.token, data.user);
			},
		}),
		[user, token, loading, e2eKeyLost, resetE2EKeys, logout, start]
	);

	return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
	const ctx = useContext(AuthContext);
	if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
	return ctx;
};
