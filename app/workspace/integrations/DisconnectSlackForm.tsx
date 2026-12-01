"use client";

import { disconnectSlackIntegration } from "./actions";

export default function DisconnectSlackForm({ organizationId, integrationId }: { organizationId: string; integrationId: string }) {
  return <form action={disconnectSlackIntegration} onSubmit={(event) => {
    if (!window.confirm("Disconnect this Slack workspace? Central will delete its stored Slack credentials.")) event.preventDefault();
  }}>
    <input type="hidden" name="organization_id" value={organizationId}/>
    <input type="hidden" name="integration_id" value={integrationId}/>
    <button className="finance-action-button integration-remove" type="submit">Disconnect Slack</button>
  </form>;
}
