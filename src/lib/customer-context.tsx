// Customer session state for the UI, plus the address CRUD surface.
//
// Kept deliberately small: one provider mounted in __root, and a hook for consumers. The server is
// the source of truth for the session (the cookie is httpOnly and unreadable from JS), so the only
// way to know if someone is signed in is to ask /api/v1/customer/me once on mount.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  ApiClientError,
  customerApi,
  type AddressInput,
  type PublicAddress,
  type PublicCustomer,
  type RegisterPayload,
} from "@/lib/customer-api";
import { announceSessionChanged } from "@/lib/whoami-context";

type CustomerState = {
  /** null = signed out. undefined = still checking (first paint). */
  customer: PublicCustomer | null | undefined;
  addresses: PublicAddress[];
  addressesLoading: boolean;
  refresh: () => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (input: {
    username?: string | null;
    displayName?: string | null;
    email?: string;
    phone?: string | null;
  }) => Promise<void>;
  saveAddress: (input: AddressInput, id?: number) => Promise<void>;
  removeAddress: (id: number) => Promise<void>;
};

const Ctx = createContext<CustomerState | null>(null);

export function CustomerProvider({ children }: { children: ReactNode }) {
  const [customer, setCustomer] = useState<PublicCustomer | null | undefined>(undefined);
  const [addresses, setAddresses] = useState<PublicAddress[]>([]);
  const [addressesLoading, setAddressesLoading] = useState(false);

  const loadAddresses = useCallback(async () => {
    setAddressesLoading(true);
    try {
      const r = await customerApi.listAddresses();
      setAddresses(r.addresses);
    } catch (err) {
      // A signed-out or expired session here is normal, not an error worth surfacing.
      if (!(err instanceof ApiClientError && (err.status === 401 || err.status === 0))) {
        console.error("Could not load addresses", err);
      }
      setAddresses([]);
    } finally {
      setAddressesLoading(false);
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const r = await customerApi.me();
      if (!r.customer) {
        setCustomer(null);
        setAddresses([]);
        return;
      }
      setCustomer(r.customer);
      await loadAddresses();
    } catch {
      // Offline, or a session the server could not read: treat as signed out.
      setCustomer(null);
      setAddresses([]);
    }
  }, [loadAddresses]);

  // One handshake on mount. This also primes the CSRF token for later writes.
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const register = useCallback(
    async (payload: RegisterPayload) => {
      const r = await customerApi.register(payload);
      setCustomer(r.customer);
      await loadAddresses();
      announceSessionChanged();
    },
    [loadAddresses],
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const r = await customerApi.login(email, password);
      setCustomer(r.customer);
      await loadAddresses();
      announceSessionChanged();
    },
    [loadAddresses],
  );

  const logout = useCallback(async () => {
    try {
      await customerApi.logout();
    } finally {
      setCustomer(null);
      setAddresses([]);
      announceSessionChanged();
    }
  }, []);

  const updateProfile = useCallback(
    async (input: {
      username?: string | null;
      displayName?: string | null;
      email?: string;
      phone?: string | null;
    }) => {
      const r = await customerApi.updateProfile(input);
      setCustomer(r.customer);
      announceSessionChanged();
    },
    [],
  );

  const saveAddress = useCallback(
    async (input: AddressInput, id?: number) => {
      if (id === undefined) await customerApi.createAddress(input);
      else await customerApi.updateAddress(id, input);
      await loadAddresses();
    },
    [loadAddresses],
  );

  const removeAddress = useCallback(
    async (id: number) => {
      await customerApi.deleteAddress(id);
      await loadAddresses();
    },
    [loadAddresses],
  );

  const value = useMemo<CustomerState>(
    () => ({
      customer,
      addresses,
      addressesLoading,
      refresh,
      register,
      login,
      logout,
      updateProfile,
      saveAddress,
      removeAddress,
    }),
    [
      customer,
      addresses,
      addressesLoading,
      refresh,
      register,
      login,
      logout,
      updateProfile,
      saveAddress,
      removeAddress,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCustomer(): CustomerState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useCustomer must be used inside <CustomerProvider>");
  return v;
}
