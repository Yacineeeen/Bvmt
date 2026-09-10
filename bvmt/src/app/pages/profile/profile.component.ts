import { Component, OnInit, inject } from '@angular/core';
import { PageBreadcrumbComponent } from '../../shared/components/common/page-breadcrumb/page-breadcrumb.component';
import { LabelComponent } from '../../shared/components/form/label/label.component';
import { InputFieldComponent } from '../../shared/components/form/input/input-field.component';
import { ButtonComponent } from '../../shared/components/ui/button/button.component';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-profile',
  imports: [
    PageBreadcrumbComponent,
    LabelComponent,
    InputFieldComponent,
    ButtonComponent,
  ],
  templateUrl: './profile.component.html',
})
export class ProfileComponent implements OnInit {
  private readonly auth = inject(AuthService);

  firstName = '';
  lastName = '';
  email = '';
  phone = '';
  password = '';
  message = '';
  error = '';
  saving = false;

  ngOnInit(): void {
    const user = this.auth.currentUser();
    if (user) {
      this.firstName = user.first_name;
      this.lastName = user.last_name;
      this.email = user.email;
      this.phone = user.phone || '';
    }
  }

  saveProfile(): void {
    this.saving = true;
    this.message = '';
    this.error = '';
    this.auth.updateProfile({
      first_name: this.firstName,
      last_name: this.lastName,
      phone: this.phone,
      password: this.password || undefined,
    }).subscribe({
      next: () => {
        this.password = '';
        this.message = 'Profile updated successfully.';
        this.saving = false;
      },
      error: (err) => {
        this.error = err?.error?.error || 'Unable to update profile.';
        this.saving = false;
      },
    });
  }

  logout(): void {
    this.auth.logout();
  }
}
