# Stopping live editing keeps the note Synced

Stopping live editing on a Connected note turns it back into an ordinary Synced note that holds the latest accepted text. One server transaction removes every agent grant and pending agent setup, drops the collaboration marker and bumps the note's revision, so a late agent edit or a tab's queued update is refused from that moment on. We chose this over making the note Local only, because people stop live editing to end agent access, not to take the note off their other devices. Local only would delete the cloud copy those devices sync from, and they would each be left with a separate copy.

## Considered Options

- **Local only.** This ends cloud access along with agent access, and the person can already get there in a second step with Stop syncing. As a single step, it removes the cloud copy every other device relies on.
- **Keep the history and only revoke grants.** This is cheaper, but the note would still accept only collaboration updates, and the person would still see a connected note with no agents.

## Consequences

- The note's change history and saved versions are deleted, in batches when they're long. The note can't be connected again until that finishes, because a new connection restarts its versions at 0.
- Each device converts its copy when the server first reports that the note is no longer connected. Typing the open editor made on top of the final text stays in the editor and uploads as an ordinary edit. Any other unsent text from that device is saved as Kept text.
- Stopping needs a connection, like deleting a connected note: until the server confirms, agents may still have access.
