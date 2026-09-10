
import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { LabelComponent } from '../../form/label/label.component';
import { CheckboxComponent } from '../../form/input/checkbox.component';
import { InputFieldComponent } from '../../form/input/input-field.component';
import { ButtonComponent } from '../../ui/button/button.component';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../../../core/services/auth.service';

@Component({
  selector: 'app-signup-form',
  imports: [
    LabelComponent,
    CheckboxComponent,
    InputFieldComponent,
    ButtonComponent,
    RouterModule,
    FormsModule
],
  templateUrl: './signup-form.component.html',
  styles: ``
})
export class SignupFormComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  showPassword = false;
  isChecked = false;
  loading = false;
  error = '';

  fname = '';
  lname = '';
  email = '';
  password = '';
  phone = '';

  togglePasswordVisibility() {
    this.showPassword = !this.showPassword;
  }

  onSignUp() {
    this.loading = true;
    this.error = '';
    this.auth.register({
      first_name: this.fname,
      last_name: this.lname,
      email: this.email,
      password: this.password,
      phone: this.phone,
    }).subscribe({
      next: () => {
        this.loading = false;
        this.router.navigate(['/market']);
      },
      error: (err: { error?: { error?: string }; message?: string; status?: number }) => {
        this.loading = false;
        if (err?.status === 0 || err?.message?.includes('Http failure')) {
          this.error = 'Cannot reach the API. Start XAMPP (Apache on port 8080) and restart ng serve.';
        } else {
          this.error = err?.error?.error || 'Registration failed.';
        }
      },
    });
  }
}
