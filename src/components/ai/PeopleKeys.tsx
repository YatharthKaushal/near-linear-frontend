"use client";

import { observer } from "mobx-react-lite";
import { Button } from "@/components/ui/Button";
import { Menu } from "@/components/ui/Menu";
import { gatewayJson, when } from "@/lib/ai/gatewayApi";
import type { KeyView, KillSwitch } from "@/lib/ai/types";
import { showToast } from "@/lib/toast";
import { useDirectory } from "./directory";
import { describeError } from "./GatewayGate";
import s from "./ai.module.css";

/** Every personal gateway key in the workspace, with revoke and per-person suspend. */
function PeopleKeysInner({ keys, kill, reload }: { keys: KeyView[]; kill: KillSwitch; reload: () => Promise<void> }) {
  const dir = useDirectory();
  async function revoke(k: KeyView) {
    try {
      await gatewayJson("DELETE", `/keys/${k.id}`);
      showToast("Key revoked");
      await reload();
    } catch (e) {
      showToast(describeError(e));
    }
  }
  async function suspend(userId: string, on: boolean) {
    try {
      const users = on ? [...new Set([...kill.users, userId])] : kill.users.filter((u) => u !== userId);
      await gatewayJson("PUT", "/killswitch", { global: kill.global, message: kill.message, providers: kill.providers, users });
      showToast(on ? "Person suspended" : "Person resumed");
      await reload();
    } catch (e) {
      showToast(describeError(e));
    }
  }
  if (keys.length === 0) return <p className={s.empty}>Nobody has created a gateway key yet.</p>;
  return (
    <div className={s.stack}>
      <p className={s.note}>Revoke keys when someone leaves: the gateway cannot see that a person was removed from PMS, so a key keeps working until it expires or is revoked here. Suspending a person blocks all their keys and chats at once.</p>
      <div className={s.tableWrap}>
        <table className={s.table} aria-label="Gateway keys">
          <thead><tr><th>Person</th><th>Key</th><th>Last used</th><th>Expires</th><th>Status</th><th aria-label="Actions" /></tr></thead>
          <tbody>
            {keys.map((k) => {
              const suspended = kill.users.includes(k.userId);
              return (
                <tr key={k.id}>
                  <td><strong>{dir.personName(k.userId) !== k.userId ? dir.personName(k.userId) : k.userEmail || k.userId}</strong><small>{k.userEmail || k.userId}</small></td>
                  <td data-label="Key">{k.name}<small>{k.prefix}…{k.last4}</small></td>
                  <td data-label="Last used">{when(k.lastUsedAt)}</td>
                  <td data-label="Expires">{k.expiresAt ? when(k.expiresAt) : "Never"}</td>
                  <td data-label="Status"><span className={s.badge} data-tone={suspended ? "bad" : k.active ? "good" : "idle"}>{suspended ? "Suspended" : k.revokedAt ? "Revoked" : k.active ? "Active" : "Expired"}</span></td>
                  <td>
                    <Menu align="end" trigger={<Button aria-label={`Manage ${k.name}`} size={28}>•••</Button>} items={[
                      { label: "Revoke key", disabled: k.revokedAt !== null, onSelect: () => void revoke(k) },
                      { label: suspended ? "Resume person" : "Suspend person", onSelect: () => void suspend(k.userId, !suspended) },
                    ]} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
export const PeopleKeys = observer(PeopleKeysInner);
