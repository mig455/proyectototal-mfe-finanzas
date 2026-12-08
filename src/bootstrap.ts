import { bootstrapApplication } from '@angular/platform-browser';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter, RouterOutlet } from '@angular/router';
import { Component } from '@angular/core';
import { routes } from './app/app.routes';

@Component({ selector: 'app-root', imports: [RouterOutlet], template: '<router-outlet />' })
class App {}
bootstrapApplication(App, { providers: [provideHttpClient(), provideRouter(routes)] }).catch(error => console.error(error));
