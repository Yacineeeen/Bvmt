import { Component, inject } from '@angular/core';
import { DropdownComponent } from '../../ui/dropdown/dropdown.component';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { DropdownItemTwoComponent } from '../../ui/dropdown/dropdown-item/dropdown-item.component-two';
import { AuthService } from '../../../../core/services/auth.service';

@Component({
  selector: 'app-user-dropdown',
  templateUrl: './user-dropdown.component.html',
  imports:[CommonModule,RouterModule,DropdownComponent,DropdownItemTwoComponent]
})
export class UserDropdownComponent {
  readonly auth = inject(AuthService);
  isOpen = false;

  toggleDropdown() {
    this.isOpen = !this.isOpen;
  }

  closeDropdown() {
    this.isOpen = false;
  }

  signOut(): void {
    this.closeDropdown();
    this.auth.logout();
  }

  displayName(): string {
    const user = this.auth.currentUser();
    return user ? user.first_name : 'Guest';
  }

  fullName(): string {
    const user = this.auth.currentUser();
    return user ? `${user.first_name} ${user.last_name}` : 'Guest User';
  }

  email(): string {
    return this.auth.currentUser()?.email || '';
  }

  userInitials(): string {
    const user = this.auth.currentUser();
    if (!user) return 'YA';
    const first = (user.first_name || '').charAt(0).toUpperCase();
    const last = (user.last_name || '').charAt(0).toUpperCase();
    return `${first}${last}` || 'YA';
  }
}
