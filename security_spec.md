# Security Specification for MPE 3 Video Downloader

## Data Invariants
1. A user can only read/write their own profile data.
2. A playlist can only be edited by its owner.
3. Tracks within a playlist can only be added or removed by the playlist owner.
4. All timestamps must be server-generated.
5. All IDs must be strictly validated.
6. Identity fields (ownerId) are immutable after creation.

## The "Dirty Dozen" Payloads (Failure Cases)
1. **Identity Spoofing**: Creating a user profile with someone else's UID.
2. **Identity Spoofing**: Creating a playlist with someone else as `ownerId`.
3. **Privilege Escalation**: Modifying someone else's playlist.
4. **Data Poisoning**: Injecting a 1MB string into a track name.
5. **ID Poisoning**: Using a 2KB string as a document ID.
6. **Relational Sync Break**: Adding a track to a non-existent playlist.
7. **Bypassing Invariants**: Changing the `ownerId` of an existing playlist.
8. **Timeline Corruption**: Setting a future `createdAt` timestamp from the client.
9. **Timeline Corruption**: Removing `updatedAt` update requirement.
10. **Orphaned Writes**: Creating a playlist track without an owner relationship check.
11. **Type Poisoning**: Sending a boolean for `name` field.
12. **Bulk Read Attack**: Querying all playlists without being an owner.
