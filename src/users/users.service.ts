import { ConflictException, Injectable } from '@nestjs/common';
import { User } from '../library/library.models.js';
import { findOrThrow } from '../library/library.helpers.js';
import type { UserChanges, UserId } from '../library/library.types.js';
@Injectable()
export class UsersService {
  private readonly users = new Map<UserId, User>();
  private readonly passwordHashes = new Map<UserId, string>();

  registerUser(user: User): User {
    this.users.set(user.id, user);
    return user;
  }

  createUser(name: string, email: string): User {
    const user = new User(name, email);
    this.users.set(user.id, user);
    return user;
  }

  createAuthenticatedUser(
    name: string,
    email: string,
    passwordHash: string,
  ): User {
    const normalizedEmail = email.trim().toLowerCase();
    const emailExists = Array.from(this.users.values()).some(
      (user) => user.contactEmail.trim().toLowerCase() === normalizedEmail,
    );
    if (emailExists) {
      throw new ConflictException('An account with this email already exists');
    }

    const user = new User(name, normalizedEmail);
    this.users.set(user.id, user);
    this.passwordHashes.set(user.id, passwordHash);
    return user;
  }

  findCredentialsByEmail(
    email: string,
  ): { user: User; passwordHash: string } | undefined {
    const normalizedEmail = email.trim().toLowerCase();
    for (const [userId, passwordHash] of this.passwordHashes) {
      const user = this.users.get(userId);
      if (user?.contactEmail === normalizedEmail) {
        return { user, passwordHash };
      }
    }
    return undefined;
  }

  findAuthenticatedUserById(id: UserId): User | undefined {
    return this.passwordHashes.has(id) ? this.users.get(id) : undefined;
  }

  findAll(): User[] {
    return Array.from(this.users.values());
  }

  findById(id: UserId): User {
    return findOrThrow(this.users, id, 'User');
  }

  updateChanges(id: UserId, changes: UserChanges): User {
    const user = this.findById(id);
    user.update(changes);
    return user;
  }
  remove(id: UserId): void {
    const user = findOrThrow(this.users, id, 'User');

    if (user.hasActiveLoans()) {
      throw new ConflictException('Cannot delete a user with active loans');
    }

    this.users.delete(id);
    this.passwordHashes.delete(id);
  }
}
