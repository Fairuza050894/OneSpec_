from django.urls import path
from . import views

urlpatterns = [
    path('api/v2/invoices/', views.list_invoices),
    path('api/v2/invoices/<int:invoice_id>/', views.get_invoice),
]
