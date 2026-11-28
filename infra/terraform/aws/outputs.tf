output "app_url" {
  description = "Deployed storefront"
  value       = "http://${aws_eip.bytevault.public_ip}"
}

output "swagger_url" {
  value = "http://${aws_eip.bytevault.public_ip}/swagger-ui.html"
}

output "eureka_url" {
  value = "http://${aws_eip.bytevault.public_ip}:8761"
}

output "ssh_command" {
  value = var.key_name == "" ? "SSH disabled (set key_name to enable)" : "ssh ubuntu@${aws_eip.bytevault.public_ip}"
}

output "note" {
  value = "First boot builds all images on the instance: allow ~10-15 minutes before the URL responds."
}
